"""Beautiful Ones Light — NAUTILUS HARP (Option B, xenobiology scratch redesign).

Open calcareous coral-bone lyre enclosing genuine negative space, suspending a
pulsing bioluminescent organ bridged by veined iridescent harp-membranes,
glowing violet vascular trabeculae, and a branching prow coral crown.

Envelope (driver CLASSES.light): l = 7.8.
Geometry is authored in review concept coordinates and uniformly fitted via
sf.fit_sculpt(parts + glow, l). Every organ, membrane, lattice, and filament
is physically rooted for ONE CONNECTED BODY connectivity.
"""
import math

from . import surface as sf

TAU = math.tau

# Linear-RGB xenobiology palette (warm bone-nacre + abyssal indigo + aqua/violet glow).
_BONE = sf.sculpt_color('#c8b9a8')
_FLESH = sf.sculpt_color('#261e48')
_FLESH_DARK = sf.sculpt_color('#131126')
_MEM_ROOT = sf.sculpt_color('#2d2558')
_MEM_MID = sf.sculpt_color('#5d96c8')
_MEM_EDGE = sf.sculpt_color('#84d8eb')
_PEARL = sf.sculpt_color('#ded6cc')
_LATTICE = sf.sculpt_color('#9d68ff')
_NERVE = sf.sculpt_color('#5af4e8')
_CORE = sf.sculpt_color('#c282ff')
_WARM = sf.sculpt_color('#f8b674')

_SEG_SCALE = (0.32, 0.48, 0.72, 1.0)


def _s(base, detail, floor=4):
    return max(floor, int(round(base * _SEG_SCALE[detail])))


def _sail_color(u, v):
    base = sf.sculpt_color_lerp(_MEM_ROOT, _MEM_MID, sf.xeno_smoothstep(0.0, 0.55, v))
    base = sf.sculpt_color_lerp(base, _MEM_EDGE, sf.xeno_smoothstep(0.45, 1.0, v) * 0.8)
    ray = (0.5 + 0.5 * math.cos(u * math.pi * 16.0 + v * 2.4)) ** 3
    return sf.sculpt_color_lerp(base, _PEARL, ray * (0.18 + 0.25 * v))


def build_light(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Beautiful Ones Nautilus Harp (light class)."""
    # 1. Sleek tapered bone-and-flesh prow crest joining the twin lyre arms.
    def prow_spine(u):
        return (0.0, math.sin(u * math.pi) * 0.12 - (1.0 - u) * 0.06, -2.85 + u * 1.85)

    def prow_profile(u, th):
        env = math.sin((u ** 0.78) * math.pi)
        rx = 0.025 + 0.36 * env
        ry = 0.025 + 0.24 * env
        ridge = 1.0 + 0.20 * math.cos(th * 4.0)
        return (math.cos(th) * rx * ridge, math.sin(th) * ry * ridge)

    def prow_color(u, th):
        crest = sf.xeno_smoothstep(-0.15, 0.75, math.sin(th))
        return sf.sculpt_color_lerp(_FLESH, _BONE, crest * 0.85 * (0.42 + 0.58 * u))

    sf.xeno_loft(parts, 'nh_prow', prow_spine, prow_profile, hull_mat, prow_color,
                 u_segs=_s(28, detail, 10), v_segs=_s(20, detail, 8))

    # Central spinal bridge anchoring the prow crest cleanly into the suspended organ.
    sf.xeno_arch(glow, 'nh_spine_nerve',
                 [(0.0, 0.02, -1.65), (0.0, 0.04, -0.75), (0.0, 0.04, 0.2), (0.0, 0.02, 1.1)],
                 lambda t: 0.055 * (1.0 - 0.3 * t), glow_mat, _NERVE,
                 flute_amp=0.05, flute_count=3, segs=_s(16, detail, 6), sides=_s(8, detail, 5))

    # 2. Twin sweeping calcareous lyre-horns enclosing the open hollow nave.
    for side in (-1.0, 1.0):
        tag = 'r' if side > 0 else 'l'
        outer_pts = [
            (side * 0.06, 0.04, -2.52),
            (side * 0.88, 0.26, -1.25),
            (side * 1.78, 0.36, 0.05),
            (side * 1.52, 0.14, 1.45),
            (side * 0.62, -0.02, 2.55),
            (side * 0.16, 0.08, 3.12),
        ]
        sf.xeno_arch(parts, f'nh_lyre_outer_{tag}', outer_pts,
                     lambda t: 0.155 * math.sin((t ** 0.6) * math.pi * 0.94) + 0.026,
                     hull_mat, _BONE, flute_amp=0.22, flute_count=5, twist=side * 0.8,
                     segs=_s(36, detail, 12), sides=_s(12, detail, 6))

        lower_pts = [
            (side * 0.06, -0.04, -2.18),
            (side * 0.68, -0.34, -0.78),
            (side * 1.24, -0.36, 0.45),
            (side * 0.78, -0.18, 1.65),
            (side * 0.18, -0.02, 2.45),
        ]
        sf.xeno_arch(parts, f'nh_lyre_lower_{tag}', lower_pts,
                     lambda t: 0.09 * math.sin(t * math.pi) + 0.022,
                     hull_mat, _BONE, flute_amp=0.14, flute_count=3,
                     segs=_s(28, detail, 10), sides=_s(10, detail, 6))

        # Vascular trabeculae bridging upper & lower bone ribs (glowing violet).
        strands = 10 if detail >= 2 else (6 if detail == 1 else 4)
        sf.xeno_lattice(glow, f'nh_lattice_{tag}', outer_pts[:5], lower_pts,
                        glow_mat, _LATTICE, strands=strands,
                        arch_out=(side * 0.14, 0.02, 0.0), radius=0.024,
                        segs=_s(8, detail, 4), sides=6 if detail >= 2 else 5)

        # Resonant harp-membrane spanning from the central suspended organ out to each lyre arm.
        # Root seats at x=side*0.20 (firmly inside the central organ rx=0.46) for solid contact.
        sf.xeno_sail(
            parts, glow, f'nh_harp_{tag}',
            root_fn=lambda u, sd=side: (sd * (0.20 + 0.12 * math.sin(u * math.pi)), 0.02, -0.92 + u * 2.15),
            tip_fn=lambda u, sd=side: (sd * (0.42 + 1.28 * math.sin(u * math.pi)), 0.24 * math.sin(u * math.pi), -1.15 + u * 3.15),
            mat=hull_mat, color_fn=_sail_color,
            camber_fn=lambda u, v: (0.0, math.sin(v * math.pi) * 0.18, 0.0),
            ruffle_amp=0.045, ruffle_freq=7.0, thickness=0.036,
            u_segs=_s(24, detail, 8), v_segs=_s(10, detail, 4),
            rib_count=6 if detail >= 2 else 3, rib_mat=glow_mat, rib_color=_NERVE, rib_radius=0.014,
        )

        # Sweeping dorsal fin-veil unfurling off the outer lyre ridge.
        sf.xeno_sail(
            parts, glow, f'nh_dorsal_veil_{tag}',
            root_fn=lambda u, sd=side: (sd * (0.76 + 0.90 * math.sin(u * math.pi)), 0.26 * math.sin(u * math.pi), -1.1 + u * 3.35),
            tip_fn=lambda u, sd=side: (sd * (1.24 + 1.12 * math.sin(u * math.pi)), 0.70 * math.sin(u * math.pi), -0.7 + u * 3.75),
            mat=hull_mat, color_fn=_sail_color,
            camber_fn=lambda u, v, sd=side: (sd * math.sin(v * math.pi) * 0.12, 0.0, 0.0),
            ruffle_amp=0.055, ruffle_freq=6.0, thickness=0.032,
            u_segs=_s(20, detail, 7), v_segs=_s(8, detail, 4),
            rib_count=4 if detail >= 2 else 2, rib_mat=hull_mat, rib_color=_BONE, rib_radius=0.018,
            rib_to_glow=False,
        )

    # 3. Suspended glowing organ-heart held inside the open lyre negative space.
    sf.xeno_organ(parts, 'nh_organ_shell', (0.0, 0.04, 0.12), (0.46, 0.34, 0.98),
                  hull_mat,
                  lambda u, v: sf.sculpt_color_lerp(_FLESH_DARK, _FLESH, 0.3 + 0.7 * math.sin(v * math.pi)),
                  lobe_freq=4, lobe_amp=0.11, u_segs=_s(22, detail, 10), v_segs=_s(14, detail, 8))

    # Glowing dorsal bioluminescent mantle-crest cradling the organ top.
    sf.xeno_shell(
        glow, 'nh_organ_hood',
        point_fn=lambda u, v: (
            math.sin((v - 0.5) * math.pi * 1.1) * 0.54 * (0.35 + 0.65 * math.sin(u * math.pi)),
            math.cos((v - 0.5) * math.pi * 1.1) * 0.54 * (0.35 + 0.65 * math.sin(u * math.pi)) * 0.72 + 0.14,
            -0.85 + u * 2.02,
        ),
        thickness_fn=lambda u, v: 0.06 * math.sin(u * math.pi) + 0.02,
        mat=glow_mat,
        color_fn=lambda u, v, is_out: sf.sculpt_color_lerp(_CORE, _WARM, math.sin(u * math.pi) * 0.45),
        u_segs=_s(20, detail, 8), v_segs=_s(12, detail, 6),
    )

    # 4. Branching coral sensory antlers at the tapered prow.
    sf.xeno_coral_crown(parts, glow, 'nh_crown',
                        origin=(0.0, 0.08, -2.55), direction=(0.0, 0.28, -1.0),
                        bone_mat=hull_mat, bone_col=_BONE, glow_mat=glow_mat, tip_col=_NERVE,
                        count=5, spread=0.52, length=0.65, radius=0.022, seed=19, detail=detail)

    # 5. Trailing central resonance filaments bridging the aft lyre tips.
    for i in (-1, 0, 1):
        sf.xeno_arch(glow, f'nh_tail_{i + 1}',
                     [(i * 0.14, 0.02, 0.92), (i * 0.24, -0.05 + abs(i) * 0.06, 2.08), (i * 0.10, 0.04, 3.22)],
                     lambda t: max(0.008, 0.032 * ((1.0 - t) ** 1.15) + 0.008),
                     glow_mat, _NERVE if i != 0 else _WARM,
                     flute_amp=0.04, flute_count=3, segs=_s(18, detail, 6), sides=6)

    sf.fit_sculpt(parts + glow, l)
