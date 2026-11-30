"""Beautiful Ones Freighter — SPORE-ARK (Option A, xenobiology scratch redesign).

Titanic mycelial seed-bearer: immense fluted living trunk cradling six massive
glowing amber-and-aqua embryonic cargo pods inside heavy flank bone rib-cradles,
crowned along its spine by five sculpted terraced fungal shelf-canopies with
luminous underside gill rings, colossal veined glide-veils, and a prow antler grove.

Envelope (driver CLASSES.freighter): l = 74.0.
LODs 3..0 scale tessellation tightly so lod3 (detail=0) stays under the 4,000
triangle charter cap while preserving every iconic silhouette feature.
"""
import math

from . import surface as sf

_BONE = sf.sculpt_color('#c7b8a4')
_FLESH = sf.sculpt_color('#251a40')
_TEAL = sf.sculpt_color('#2e5e6e')
_SHELF_TOP = sf.sculpt_color('#cfc0ad')
_SHELF_CREST = sf.sculpt_color('#8a72a6')
_SHELF_GILL = sf.sculpt_color('#442f68')
_MEM_ROOT = sf.sculpt_color('#1f3b4a')
_MEM_MID = sf.sculpt_color('#58b4b4')
_MEM_EDGE = sf.sculpt_color('#84f6e4')
_PEARL = sf.sculpt_color('#dfd5c6')
_NERVE = sf.sculpt_color('#6af5e2')
_CORE = sf.sculpt_color('#5ed8ca')
_WARM = sf.sculpt_color('#ffba6c')

_SEG_SCALE = (0.20, 0.34, 0.62, 1.0)


def _s(base, detail, floor=4):
    return max(floor, int(round(base * _SEG_SCALE[detail])))


def _sail_color(u, v):
    base = sf.sculpt_color_lerp(_MEM_ROOT, _MEM_MID, sf.xeno_smoothstep(0.0, 0.55, v))
    base = sf.sculpt_color_lerp(base, _MEM_EDGE, sf.xeno_smoothstep(0.50, 1.0, v) * 0.78)
    ray = (0.5 + 0.5 * math.cos(u * math.pi * 20.0 + v * 2.5)) ** 3
    return sf.sculpt_color_lerp(base, _PEARL, ray * (0.16 + 0.24 * v))


def build_freighter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Beautiful Ones Spore-Ark (freighter class)."""
    # 1. Titanic deep-violet ribbed living trunk.
    def trunk_spine(u):
        return (0.0, math.sin(u * math.pi) * 0.32 - 0.25, -7.2 + u * 14.8)

    def trunk_profile(u, th):
        env = math.sin((u ** 0.56) * math.pi)
        bulk = 1.0 + 0.18 * math.sin(u * math.pi * 3.0)
        rx = 0.18 + 2.18 * env * bulk
        ry = 0.16 + 1.44 * env
        flute = 1.0 + 0.12 * math.cos(th * 8.0)
        return (math.cos(th) * rx * flute, math.sin(th) * ry * flute)

    def trunk_col(u, th):
        ridge = sf.xeno_smoothstep(0.32, 0.92, math.cos(th * 8.0))
        base = sf.sculpt_color_lerp(_FLESH, _TEAL, sf.xeno_smoothstep(0.4, 0.9, u) * 0.35)
        return sf.sculpt_color_lerp(base, _BONE, ridge * 0.58)

    sf.xeno_loft(parts, 'sa_trunk', trunk_spine, trunk_profile, hull_mat, trunk_col,
                 u_segs=_s(42, detail, 10), v_segs=_s(28, detail, 8))

    # 2. Six massive glowing amber & aqua embryonic cargo pods inside flank bone rib-cradles.
    pod_z = (-3.1, 0.05, 3.2)
    pod_scale = (1.08, 1.24, 0.98)

    for side in (-1.0, 1.0):
        tag = 'r' if side > 0 else 'l'
        # Sweeping longitudinal flank bone rails framing the 3 cargo pod bays.
        rail_up = [
            (side * 1.15, 0.62, -5.75),
            (side * 2.90, 0.92, -2.60),
            (side * 3.25, 0.88, 0.40),
            (side * 2.70, 0.62, 3.60),
            (side * 0.90, 0.22, 6.45),
        ]
        rail_lo = [
            (side * 1.05, -0.72, -5.55),
            (side * 2.82, -1.16, -2.50),
            (side * 3.15, -1.20, 0.40),
            (side * 2.62, -0.92, 3.50),
            (side * 0.82, -0.32, 6.25),
        ]
        sf.xeno_arch(parts, f'sa_rail_up_{tag}', rail_up,
                     lambda t: 0.28 * math.sin((t ** 0.6) * math.pi * 0.94) + 0.06,
                     hull_mat, _BONE, flute_amp=0.18, flute_count=5,
                     segs=_s(28, detail, 8), sides=_s(10, detail, 5))
        if detail >= 1:
            sf.xeno_arch(parts, f'sa_rail_lo_{tag}', rail_lo,
                         lambda t: 0.24 * math.sin((t ** 0.6) * math.pi * 0.94) + 0.06,
                         hull_mat, _BONE, flute_amp=0.16, flute_count=4,
                         segs=_s(24, detail, 7), sides=_s(8, detail, 5))

        for idx, (z, sc) in enumerate(zip(pod_z, pod_scale)):
            # Position pods at x = side * (2.52 * sc * 0.92) so they contact BOTH trunk flank AND bone ribs.
            px = side * (2.48 * sc * 0.92)
            py = -0.22
            p_col = _WARM if idx % 2 == 0 else _CORE
            p_hi = _NERVE if idx % 2 == 0 else _WARM
            sf.xeno_organ(
                glow, f'sa_pod_{tag}_{idx}', (px, py, z),
                (1.06 * sc, 0.92 * sc, 1.38 * sc), glow_mat,
                lambda u, v, c0=p_col, c1=p_hi: sf.sculpt_color_lerp(c0, c1, math.sin(v * math.pi) * 0.35),
                lobe_freq=5, lobe_amp=0.08,
                u_segs=_s(16, detail, 6), v_segs=_s(10, detail, 5),
            )

            # Curved bone rib-cradles clasping each pod (2 per pod at lod0/1, 1 per pod at lod2/3).
            offsets = (-0.60 * sc, 0.60 * sc) if detail >= 2 else (0.0,)
            for oi, z_off in enumerate(offsets):
                sf.xeno_arch(
                    parts, f'sa_cradle_{tag}_{idx}_{oi}',
                    [
                        (side * 1.25, 0.82, z + z_off * 0.72),
                        (side * (2.80 * sc * 0.94), 0.72 * sc, z + z_off),
                        (side * (3.62 * sc * 0.94), -0.22, z + z_off),
                        (side * (2.72 * sc * 0.94), -1.24 * sc, z + z_off),
                        (side * 1.15, -1.05, z + z_off * 0.72),
                    ],
                    lambda t: 0.20 * (0.75 + 0.35 * math.sin(t * math.pi)),
                    hull_mat, _BONE, flute_amp=0.14, flute_count=4,
                    segs=_s(18, detail, 6), sides=_s(8, detail, 5),
                )

        # Colossal broad sweeping glide-veil wings (leading spar hugs the exact wing edge).
        def wing_tip(u, sd=side):
            s = math.sin((u ** 0.72) * math.pi)
            return (sd * (2.55 + 4.45 * s), 0.32 + 0.88 * s, -4.10 + u * 10.70)

        sf.xeno_arch(
            parts, f'sa_wing_spar_{tag}',
            [(side * 1.95, 0.42, -4.35), wing_tip(0.20), wing_tip(0.45), wing_tip(0.68)],
            lambda t: 0.28 * ((1.0 - t) ** 0.65) + 0.05,
            hull_mat, _BONE, flute_amp=0.18, flute_count=5,
            segs=_s(26, detail, 7), sides=_s(10, detail, 5),
        )

        sf.xeno_sail(
            parts, glow, f'sa_wing_{tag}',
            root_fn=lambda u, sd=side: (sd * (2.05 + 0.80 * math.sin(u * math.pi)), 0.40, -4.20 + u * 9.90),
            tip_fn=wing_tip,
            mat=hull_mat, color_fn=_sail_color,
            camber_fn=lambda u, v: (0.0, math.sin(v * math.pi) * 0.58, 0.0),
            ruffle_amp=0.16, ruffle_freq=9.0, thickness=0.095,
            u_segs=_s(26, detail, 6), v_segs=_s(10, detail, 4),
            rib_count=7 if detail >= 2 else (3 if detail == 1 else 0),
            rib_mat=glow_mat, rib_color=_NERVE, rib_radius=0.032,
        )

    # 3. Five towering terraced mycelial / shelf-fungus biosphere canopies along the dorsal spine.
    canopies = (
        (-3.25, 1.58, 1.78, 1.92, 0.07),
        (-0.75, 2.28, 2.55, 2.65, -0.05),
        (0.42, 3.02, 1.68, 1.78, 0.06),
        (2.55, 1.95, 2.02, 2.15, -0.08),
        (4.50, 1.25, 1.28, 1.42, 0.05),
    )

    for idx, (cz, cy, rx, rz, tilt) in enumerate(canopies):
        # Organic stalk column rising deep out of the dorsal trunk into the shelf canopy.
        sf.xeno_arch(
            parts, f'sa_stalk_{idx}',
            [(0.0, cy - 1.45, cz + 0.14), (tilt * 1.2, cy - 0.60, cz), (0.0, cy + 0.22, cz - 0.04)],
            lambda t, scale_r=rx / 2.0: (0.60 - 0.20 * math.sin(t * math.pi)) * scale_r,
            hull_mat, _BONE, flute_amp=0.18, flute_count=6,
            segs=_s(10, detail, 4), sides=_s(10, detail, 5),
        )

        # Sculpted fluted wavy shelf-fungus cap (warm ribbed ivory top, violet gills beneath).
        def mk_cap(z0=cz, y0=cy, r_x=rx, r_z=rz, tl=tilt, ci=idx):
            def pt(u, v):
                r_frac = 0.04 + u * 0.96
                ang = -v * math.tau
                scallop = 1.0 + 0.14 * math.sin(ang * 7.0 + ci * 1.7) + 0.06 * math.cos(ang * 3.0)
                x = math.cos(ang) * r_x * r_frac * scallop
                z = z0 + math.sin(ang) * r_z * r_frac * scallop
                dome = math.cos(r_frac * math.pi * 0.5) * 0.56 + math.sin(ang * 7.0 + ci) * 0.10 * r_frac
                return (x, y0 + dome + x * tl, z)
            return pt

        def mk_cap_col(ci=idx):
            def col(u, v, is_top):
                rib_tone = 0.5 + 0.5 * math.sin(-v * math.tau * 7.0 + ci * 1.7)
                if is_top:
                    return sf.sculpt_color_lerp(_SHELF_TOP, _SHELF_CREST, (1.0 - rib_tone) * 0.35 + u * 0.25)
                return sf.sculpt_color_lerp(_SHELF_GILL, _SHELF_TOP, u * 0.2)
            return col

        sf.xeno_shell(
            parts, f'sa_cap_{idx}',
            point_fn=mk_cap(),
            thickness_fn=lambda u, v: 0.26 * (1.0 - 0.58 * u) + 0.07,
            mat=hull_mat, color_fn=mk_cap_col(),
            u_segs=_s(12, detail, 4), v_segs=_s(24, detail, 8),
        )

        # Glowing bioluminescent spore-ring seated flush against the canopy underside (touching cap & stalk).
        if detail >= 1:
            sf.xeno_ring(
                glow, f'sa_gill_ring_{idx}', (0.0, cy + 0.06, cz),
                rx * 0.56, 0.11, glow_mat, _WARM if idx % 2 == 0 else _NERVE,
                wave_amp=0.05, wave_freq=5,
                u_segs=_s(22, detail, 8), v_segs=6,
            )

    # 4. Grand forward prow sensory antler-grove (simplified at lod3 to stay within budget).
    sf.xeno_coral_crown(parts, glow, 'sa_crown',
                        origin=(0.0, 0.28, -6.95), direction=(0.0, 0.24, -1.0),
                        bone_mat=hull_mat, bone_col=_BONE, glow_mat=glow_mat, tip_col=_NERVE,
                        count=6 if detail >= 2 else 3, spread=0.70, length=1.80, radius=0.065,
                        seed=131, detail=detail)

    sf.fit_sculpt(parts + glow, l)
