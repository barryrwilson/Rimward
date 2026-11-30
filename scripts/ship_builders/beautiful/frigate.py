"""Beautiful Ones Frigate — CORAL SPIRE (Option A, xenobiology scratch redesign).

Ancient vaulted gothic bone-cathedral: sweeping dorsal and ventral calcareous
keels joined by six fluted gothic rib-arches enclosing an open luminous nave
that suspends three glowing sanctuary globes along a spinal nerve conduit,
flanked by twin layered tiers of sweeping gossamer sails and an ancient
branching coral-antler crown at the prow.

Envelope (driver CLASSES.frigate): l = 32.0.
"""
import math

from . import surface as sf

_BONE = sf.sculpt_color('#c8b9a8')
_FLESH = sf.sculpt_color('#241e46')
_MEM_ROOT = sf.sculpt_color('#282258')
_MEM_MID = sf.sculpt_color('#6d92dc')
_MEM_EDGE = sf.sculpt_color('#84eff2')
_PEARL = sf.sculpt_color('#dfd7ce')
_LATTICE = sf.sculpt_color('#9d6cff')
_NERVE = sf.sculpt_color('#62f6ee')
_CORE = sf.sculpt_color('#9e82ff')
_WARM = sf.sculpt_color('#f8be82')

_SEG_SCALE = (0.28, 0.42, 0.68, 1.0)


def _s(base, detail, floor=4):
    return max(floor, int(round(base * _SEG_SCALE[detail])))


def _sail_color(u, v):
    base = sf.sculpt_color_lerp(_MEM_ROOT, _MEM_MID, sf.xeno_smoothstep(0.0, 0.55, v))
    base = sf.sculpt_color_lerp(base, _MEM_EDGE, sf.xeno_smoothstep(0.50, 1.0, v) * 0.78)
    ray = (0.5 + 0.5 * math.cos(u * math.pi * 18.0 + v * 2.4)) ** 3
    return sf.sculpt_color_lerp(base, _PEARL, ray * (0.16 + 0.24 * v))


def build_frigate(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Beautiful Ones Coral Spire (frigate class)."""
    # 1. Long majestic dorsal and ventral calcareous keels meeting solidly at prow & stern.
    dorsal_keel = [
        (0.0, 0.08, -5.85),
        (0.0, 1.38, -3.40),
        (0.0, 1.72, -0.80),
        (0.0, 1.48, 2.00),
        (0.0, 0.82, 4.60),
        (0.0, 0.04, 6.55),
    ]
    ventral_keel = [
        (0.0, -0.02, -5.65),
        (0.0, -1.08, -2.80),
        (0.0, -1.25, 0.00),
        (0.0, -0.92, 2.80),
        (0.0, -0.04, 6.15),
    ]
    sf.xeno_arch(parts, 'cs_dorsal_keel', dorsal_keel,
                 lambda t: 0.34 * math.sin((t ** 0.58) * math.pi * 0.94) + 0.07,
                 hull_mat, _BONE, flute_amp=0.18, flute_count=5,
                 segs=_s(42, detail, 12), sides=_s(12, detail, 6))
    sf.xeno_arch(parts, 'cs_ventral_keel', ventral_keel,
                 lambda t: 0.28 * math.sin((t ** 0.62) * math.pi * 0.94) + 0.06,
                 hull_mat, _BONE, flute_amp=0.16, flute_count=4,
                 segs=_s(36, detail, 10), sides=_s(12, detail, 6))

    # 2. Six vaulted gothic calcareous rib-arches enclosing the open inner nave.
    rib_z = (-3.8, -2.2, -0.5, 1.2, 2.85, 4.35)
    rib_spans = (1.20, 1.65, 1.78, 1.52, 1.15, 0.72)
    rib_top_y = (1.22, 1.62, 1.72, 1.56, 1.24, 0.78)
    rib_bot_y = (-0.88, -1.16, -1.24, -1.08, -0.78, -0.42)

    for i in range(len(rib_z)):
        z, sp, ty, by = rib_z[i], rib_spans[i], rib_top_y[i], rib_bot_y[i]
        for side in (-1.0, 1.0):
            tag = 'r' if side > 0 else 'l'
            sf.xeno_arch(
                parts, f'cs_rib_{i}_{tag}',
                [
                    (0.0, ty, z - 0.18),
                    (side * sp * 0.68, ty * 0.65, z),
                    (side * sp, 0.06, z + 0.24),
                    (side * sp * 0.70, by * 0.70, z + 0.12),
                    (0.0, by, z - 0.08),
                ],
                lambda t, idx=i: (0.175 - idx * 0.014) * (0.75 + 0.35 * math.sin(t * math.pi)),
                hull_mat, _BONE, flute_amp=0.16, flute_count=4,
                segs=_s(22, detail, 8), sides=_s(10, detail, 5),
            )

    # 3. Continuous glowing spinal nerve conduit anchoring prow keel -> 3 globes -> stern keel.
    sf.xeno_arch(glow, 'cs_spinal_nerve',
                 [(0.0, 0.04, -5.55), (0.0, 0.08, -2.4), (0.0, 0.06, 0.0), (0.0, 0.04, 2.3), (0.0, 0.0, 6.10)],
                 lambda t: 0.16 * math.sin(t * math.pi) + 0.055,
                 glow_mat, _NERVE, flute_amp=0.08, flute_count=4,
                 segs=_s(28, detail, 10), sides=_s(10, detail, 6))

    # Three luminous suspended sanctuary globes threaded onto the spinal nerve conduit.
    globe_specs = (
        (-2.45, (0.84, 0.78, 1.08), _WARM),
        (-0.10, (0.98, 0.88, 1.24), _WARM),
        (2.30, (0.70, 0.64, 0.94), _NERVE),
    )
    for idx, (gz, gscale, inner_tint) in enumerate(globe_specs):
        sf.xeno_organ(
            glow, f'cs_globe_{idx}', (0.0, 0.06, gz), gscale, glow_mat,
            lambda u, v, ic=inner_tint: sf.sculpt_color_lerp(_CORE, ic, math.sin(v * math.pi) * 0.55),
            lobe_freq=4, lobe_amp=0.08, u_segs=_s(20, detail, 8), v_segs=_s(12, detail, 6),
        )

    # 4. Twin layered tiers of sweeping gossamer membrane-sails & flank vascular lattices.
    for side in (-1.0, 1.0):
        tag = 'r' if side > 0 else 'l'
        # Upper grand sweeping sail spar (hugs the exact upper sail leading margin).
        def upper_tip(u, sd=side):
            s = math.sin((u ** 0.74) * math.pi)
            return (sd * (1.35 + 2.95 * s), 0.35 + 1.25 * s, -3.40 + u * 8.10)

        spar_pts = [
            (side * 1.05, 0.55, -3.50),
            upper_tip(0.20),
            upper_tip(0.45),
            upper_tip(0.68),
        ]
        sf.xeno_arch(parts, f'cs_sail_spar_{tag}', spar_pts,
                     lambda t: 0.17 * ((1.0 - t) ** 0.65) + 0.032,
                     hull_mat, _BONE, flute_amp=0.16, flute_count=4,
                     segs=_s(26, detail, 8), sides=_s(10, detail, 6))

        sf.xeno_sail(
            parts, glow, f'cs_upper_sail_{tag}',
            root_fn=lambda u, sd=side: (sd * (1.10 + 0.55 * math.sin(u * math.pi)), 0.42 * math.sin(u * math.pi) + 0.22, -3.50 + u * 7.60),
            tip_fn=upper_tip,
            mat=hull_mat, color_fn=_sail_color,
            camber_fn=lambda u, v: (0.0, math.sin(v * math.pi) * 0.36, 0.0),
            ruffle_amp=0.11, ruffle_freq=8.0, thickness=0.065,
            u_segs=_s(28, detail, 8), v_segs=_s(10, detail, 4),
            rib_count=7 if detail >= 2 else 3, rib_mat=glow_mat, rib_color=_NERVE, rib_radius=0.026,
        )

        # Lower counter-swept ventral veil-fins.
        sf.xeno_sail(
            parts, glow, f'cs_lower_sail_{tag}',
            root_fn=lambda u, sd=side: (sd * (0.90 + 0.48 * math.sin(u * math.pi)), -0.52, -2.10 + u * 6.40),
            tip_fn=lambda u, sd=side: (
                sd * (1.10 + 1.85 * math.sin((u ** 0.80) * math.pi)),
                -0.65 - 0.65 * math.sin((u ** 0.80) * math.pi),
                -1.80 + u * 6.90,
            ),
            mat=hull_mat, color_fn=_sail_color,
            camber_fn=lambda u, v: (0.0, -math.sin(v * math.pi) * 0.22, 0.0),
            ruffle_amp=0.09, ruffle_freq=7.0, thickness=0.055,
            u_segs=_s(22, detail, 8), v_segs=_s(8, detail, 4),
            rib_count=5 if detail >= 2 else 2, rib_mat=hull_mat, rib_color=_BONE, rib_radius=0.028,
            rib_to_glow=False,
        )

        # Lateral vascular lattice + longitudinal flank ribs linking all six gothic arches solidly.
        lat_up = [(side * 1.12, 0.82, -3.2), (side * 1.72, 0.90, -0.5), (side * 1.38, 0.70, 2.4), (side * 0.70, 0.40, 4.35)]
        lat_lo = [(side * 1.02, -0.60, -3.1), (side * 1.62, -0.76, -0.4), (side * 1.25, -0.60, 2.3), (side * 0.62, -0.34, 4.30)]
        sf.xeno_arch(parts, f'cs_lat_rail_up_{tag}', lat_up,
                     lambda t: 0.085 * math.sin(t * math.pi) + 0.035,
                     hull_mat, _BONE, flute_amp=0.12, flute_count=4,
                     segs=_s(20, detail, 8), sides=_s(8, detail, 5))
        sf.xeno_arch(parts, f'cs_lat_rail_lo_{tag}', lat_lo,
                     lambda t: 0.08 * math.sin(t * math.pi) + 0.032,
                     hull_mat, _BONE, flute_amp=0.12, flute_count=4,
                     segs=_s(20, detail, 8), sides=_s(8, detail, 5))
        strands = 12 if detail >= 2 else (7 if detail == 1 else 4)
        sf.xeno_lattice(
            glow, f'cs_lattice_{tag}', lat_up, lat_lo,
            glow_mat, _LATTICE, strands=strands, arch_out=(side * 0.16, 0.0, 0.0),
            radius=0.034, segs=_s(8, detail, 4), sides=6 if detail >= 2 else 5,
        )

    # 5. Ancient branching coral-antler crown rising from the forward prow keel.
    sf.xeno_coral_crown(parts, glow, 'cs_crown',
                        origin=(0.0, 0.12, -5.72), direction=(0.0, 0.30, -1.0),
                        bone_mat=hull_mat, bone_col=_BONE, glow_mat=glow_mat, tip_col=_NERVE,
                        count=6, spread=0.66, length=1.45, radius=0.055, seed=91, detail=detail)

    # 6. Trailing stern sensory filaments rooted inside the stern keel join.
    for i in (-2, -1, 0, 1, 2):
        sf.xeno_arch(glow, f'cs_tail_{i + 2}',
                     [(i * 0.14, 0.02, 5.65), (i * 0.42, -0.15 + abs(i) * 0.10, 7.10), (i * 0.26, 0.08, 8.35)],
                     lambda t: max(0.015, 0.062 * ((1.0 - t) ** 1.15) + 0.014),
                     glow_mat, _NERVE if i != 0 else _WARM,
                     flute_amp=0.05, flute_count=3, segs=_s(16, detail, 6), sides=6)

    sf.fit_sculpt(parts + glow, l)
