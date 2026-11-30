"""Beautiful Ones Cutter — CHALICE-KIN (Option A, xenobiology scratch redesign).

Six-petaled blooming coral-bone calyx oriented along the flight axis, cupping a
warm glowing sanctuary pearl inside open bone-ribbed translucent guard fronds
anchored by a braided three-strand muscular tail and trailing stabilizer veils.

Envelope (driver CLASSES.cutter): l = 12.6.
Calyx cross-section is subtly broadened laterally (1.08 X / 0.80 Y) so the
vessel glides with unmistakable forward orientation and satisfies the charter
height/length ceiling (<= 0.60).
"""
import math

from . import surface as sf

_BONE = sf.sculpt_color('#c7b8a8')
_FLESH = sf.sculpt_color('#26244f')
_VIOLET = sf.sculpt_color('#34255c')
_MEM_ROOT = sf.sculpt_color('#24385c')
_MEM_MID = sf.sculpt_color('#58b4c4')
_MEM_EDGE = sf.sculpt_color('#84f2e8')
_PEARL = sf.sculpt_color('#e2dad0')
_NERVE = sf.sculpt_color('#6af8e4')
_WARM = sf.sculpt_color('#ffba78')

_SEG_SCALE = (0.30, 0.45, 0.70, 1.0)


def _s(base, detail, floor=4):
    return max(floor, int(round(base * _SEG_SCALE[detail])))


def _rot_xy(x, y, ang):
    ca, sa = math.cos(ang), math.sin(ang)
    rx = x * ca - y * sa
    ry = x * sa + y * ca
    # Subtle horizontal flattening so cutter reads sleek and clears height/length <= 0.60.
    return (rx * 1.08, ry * 0.80)


def _sail_color(u, v):
    edge = abs(v - 0.5) * 2.0
    base = sf.sculpt_color_lerp(_MEM_MID, _MEM_ROOT, edge * 0.55)
    base = sf.sculpt_color_lerp(base, _MEM_EDGE, sf.xeno_smoothstep(0.45, 1.0, u) * 0.75)
    ray = (0.5 + 0.5 * math.cos(u * math.pi * 12.0 + v * 3.0)) ** 3
    return sf.sculpt_color_lerp(base, _PEARL, ray * 0.22)


def build_cutter(parts, glow, l, b, h, hull_mat, glow_mat, detail):
    """Build the Beautiful Ones Chalice-Kin (cutter class)."""
    # 1. Central solid calyx receptacle cup uniting the braided tail, fronds & pearl.
    sf.xeno_organ(parts, 'ck_receptacle', (0.0, 0.0, 0.48), (0.62, 0.48, 0.68),
                  hull_mat,
                  lambda u, v: sf.sculpt_color_lerp(_FLESH, _BONE, sf.xeno_smoothstep(0.2, 0.85, v) * 0.45),
                  lobe_freq=6, lobe_amp=0.07, u_segs=_s(20, detail, 10), v_segs=_s(12, detail, 6))

    # 2. Braided three-strand muscular stem-tail anchoring the blooming calyx.
    for k in range(3):
        a0 = k * (math.tau / 3.0)
        pts = []
        for i in range(11):
            t = i / 10.0
            a = a0 + t * 2.6
            rad = 0.44 * ((1.0 - t) ** 0.82) + 0.05
            pts.append((math.cos(a) * rad * 1.04, math.sin(a) * rad * 0.82, 0.28 + t * 3.65))
        sf.xeno_arch(parts, f'ck_braid_{k}', pts,
                     lambda t: 0.22 * ((1.0 - t) ** 0.72) + 0.032,
                     hull_mat, _BONE if k == 0 else _FLESH,
                     flute_amp=0.14, flute_count=4,
                     segs=_s(28, detail, 10), sides=_s(10, detail, 6))

    # 3. Warm bioluminescent sanctuary-pearl nestled safely inside the open calyx.
    # Seated deep enough in Z (-0.52 with sz=0.92 -> back reaches +0.40) to anchor solidly into receptacle.
    sf.xeno_organ(glow, 'ck_pearl', (0.0, 0.0, -0.46), (0.66, 0.50, 0.92),
                  glow_mat,
                  lambda u, v: sf.sculpt_color_lerp(_WARM, _NERVE, sf.xeno_smoothstep(0.65, 1.0, v) * 0.35),
                  lobe_freq=4, lobe_amp=0.07, u_segs=_s(22, detail, 10), v_segs=_s(14, detail, 8))

    # 4. Six elongated bone-ribbed organic guard-fronds cupping gracefully forward.
    for k in range(6):
        ang = k * (math.tau / 6.0) + math.pi / 6.0
        is_major = (k % 2 == 0)
        petal_len = 2.95 if is_major else 2.45
        flare_r = 1.44 if is_major else 1.15
        w_max = 0.46 if is_major else 0.35

        # Twin bone-ribs framing each open-cutout calyx frond.
        for s in (-1.0, 1.0):
            r_tag = 'p' if s > 0 else 'n'
            local_pts = [
                (s * 0.12, 0.38, 0.62),
                (s * w_max, 0.46 + flare_r * 0.58, 0.58 - petal_len * 0.36),
                (s * (w_max * 0.78), 0.44 + flare_r * 0.94, 0.58 - petal_len * 0.74),
                (0.0, 0.40 + flare_r * 0.62, 0.58 - petal_len),
            ]
            world_pts = [(*_rot_xy(px, py, ang), pz) for (px, py, pz) in local_pts]
            sf.xeno_arch(parts, f'ck_rib_{k}_{r_tag}', world_pts,
                         lambda t, mj=is_major: (0.115 if mj else 0.088) * (1.05 - 0.70 * t) + 0.018,
                         hull_mat, _BONE, flute_amp=0.16, flute_count=4,
                         segs=_s(22, detail, 8), sides=_s(8, detail, 5))

        # Veined inner calyx membrane stretched between the twin bone ribs.
        def mk_edge(sign, pl=petal_len, fr=flare_r, wm=w_max, a=ang):
            def fn(u):
                lx = sign * wm * math.sin((u ** 0.7) * math.pi)
                cup = math.sin((u ** 0.74) * math.pi * 0.86)
                inward = ((u - 0.74) / 0.26) ** 2 * 0.28 if u > 0.74 else 0.0
                ly = 0.42 + fr * cup - inward
                lz = 0.56 - u * pl
                wx, wy = _rot_xy(lx, ly, a)
                return (wx, wy, lz)
            return fn

        def mk_camber(a=ang):
            def fn(u, v):
                cam = math.sin(v * math.pi) * 0.18 * math.sin(u * math.pi)
                wx, wy = _rot_xy(0.0, cam, a)
                return (wx, wy, 0.0)
            return fn

        sf.xeno_sail(
            parts, glow, f'ck_mem_{k}',
            root_fn=mk_edge(-1.0), tip_fn=mk_edge(1.0),
            mat=hull_mat, color_fn=_sail_color,
            camber_fn=mk_camber(), ruffle_amp=0.025, ruffle_freq=5.0,
            thickness=0.040, u_segs=_s(18, detail, 7), v_segs=_s(8, detail, 4),
            rib_count=4 if detail >= 2 else 2, rib_mat=glow_mat, rib_color=_NERVE, rib_radius=0.014,
        )

        # Sculpted flesh-and-bone keel collar at the base of each frond.
        def mk_collar(fr=flare_r, wm=w_max, a=ang):
            def fn(u, v):
                lz = 0.66 - u * 1.15
                w = math.sin(u * math.pi) * (wm * 0.92)
                phi = (v - 0.5) * 2.0
                lx = phi * w
                ly = 0.36 + u * fr * 0.56 + (1.0 - phi * phi) * 0.14
                wx, wy = _rot_xy(lx, ly, a)
                return (wx, wy, lz)
            return fn

        sf.xeno_shell(
            parts, f'ck_collar_{k}',
            point_fn=mk_collar(),
            thickness_fn=lambda u, v: 0.11 * (1.0 - 0.48 * u) + 0.032,
            mat=hull_mat,
            color_fn=lambda u, v, is_out: sf.sculpt_color_lerp(_BONE if is_out else _VIOLET, _VIOLET, u * 0.45 if is_out else 0.2),
            u_segs=_s(14, detail, 6), v_segs=_s(8, detail, 4),
        )

        # Bioluminescent stamen-filament curling inside each major frond.
        if is_major:
            stamen_local = [
                (0.0, 0.34, 0.22),
                (0.0, 0.86, -0.78),
                (0.0, 0.94, -1.82),
                (0.0, 0.64, -2.45),
            ]
            stamen_world = [(*_rot_xy(px, py, ang), pz) for (px, py, pz) in stamen_local]
            sf.xeno_arch(glow, f'ck_stamen_{k}', stamen_world,
                         lambda t: max(0.012, 0.038 * (1.0 - 0.65 * t)),
                         glow_mat, lambda t, _th: sf.sculpt_color_lerp(_NERVE, _WARM, t ** 1.4),
                         flute_amp=0.04, flute_count=3, segs=_s(16, detail, 6), sides=6)

    # 5. Three flowing aft stabilizer veils sprouting from the braided tail.
    for k in range(3):
        a = k * (math.tau / 3.0) + 0.52
        ca, sa = math.cos(a), math.sin(a)
        sf.xeno_sail(
            parts, glow, f'ck_tail_veil_{k}',
            root_fn=lambda u, c=ca, s=sa: (c * 0.14 * (1.0 - u * 0.5) * 1.06, s * 0.14 * (1.0 - u * 0.5) * 0.82, 0.8 + u * 2.75),
            tip_fn=lambda u, c=ca, s=sa: (
                c * (0.28 + math.sin(u * math.pi) * 1.15) * 1.08,
                s * (0.28 + math.sin(u * math.pi) * 1.15) * 0.80,
                1.0 + u * 2.95,
            ),
            mat=hull_mat, color_fn=_sail_color,
            camber_fn=lambda u, v, c=ca, s=sa: (-s * math.sin(v * math.pi) * 0.14, c * math.sin(v * math.pi) * 0.10, 0.0),
            ruffle_amp=0.055, ruffle_freq=6.0, thickness=0.038,
            u_segs=_s(20, detail, 7), v_segs=_s(8, detail, 4),
            rib_count=4 if detail >= 2 else 2, rib_mat=glow_mat, rib_color=_NERVE, rib_radius=0.014,
        )

    sf.fit_sculpt(parts + glow, l)
