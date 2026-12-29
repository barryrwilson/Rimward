"""Freehold Compact station procedural texture set — Patchwork Homestead & Greenhouses.

Visual charter: docs/FactionExamples/03-freehold-compact-station.png
  - Hull: cozy salvaged patchwork plates with varied panel tones (weathered
    cream/warm tin/faded paint), prominent hand-riveted lap seams, welded patch
    repair squares, warm sun-baked rust streaks & oil drips, maintenance hatches
    & pipe clamp ribs.
  - Detail normal: hand-peened rivets, wavy weld-bead ridges, weathered brushed
    sheet-metal scratches, corrugated patches.
  - Emissive: warm cozy multi-paned homestead cabin windows with varied
    lit/half-curtained/dim apartments, warm amber workshop bays & glowing hanging
    lantern interiors.
  - Glaze: curved wrought-iron conservatory greenhouse ribs & glass panes with
    lush sunlit golden-green botanical foliage & terrace depth visible inside.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict

import numpy as np

from . import core


def _welded_repair_patches(size: int, count: int = 9, seed: int = 305) -> Dict[str, np.ndarray]:
    """Periodic overlapping welded square/rectangular salvage repair patches."""
    gen = core.rng(seed)
    mask = np.zeros((size, size), dtype=np.float32)
    weld_bead = np.zeros((size, size), dtype=np.float32)
    rivets = np.zeros((size, size), dtype=np.float32)
    tone = np.zeros((size, size), dtype=np.float32)

    x_grid = np.arange(size, dtype=np.float32)
    y_grid = np.arange(size, dtype=np.float32)

    for _ in range(count):
        cx = float(gen.random() * size)
        cy = float(gen.random() * size)
        hw = float(36 + gen.random() * 54)
        hh = float(32 + gen.random() * 48)
        p_tone = float(0.15 + gen.random() * 0.85)

        dx = np.abs(x_grid - cx)
        dx = np.minimum(dx, size - dx)
        dy = np.abs(y_grid - cy)
        dy = np.minimum(dy, size - dy)

        ex = hw - dx[None, :]
        ey = hh - dy[:, None]
        d = np.minimum(ex, ey)

        p_mask = core.smoothstep(-1.0, 2.5, d)
        wave = np.sin((x_grid[None, :] + y_grid[:, None]) * 0.45) * 0.8
        p_weld = core.smoothstep(-3.0, 0.5, d + wave) * (1.0 - core.smoothstep(2.5, 6.0, d + wave))

        ix = hw - 9.0
        iy = hh - 9.0
        r_dist = np.sqrt((np.abs(dx[None, :] - ix)) ** 2 + (np.abs(dy[:, None] - iy)) ** 2)
        p_riv = np.sqrt(np.maximum(0.0, 1.0 - (r_dist / 3.0) ** 2)) * (1.0 - core.smoothstep(2.4, 3.4, r_dist))

        tone = np.where(p_mask > mask, p_tone, tone)
        mask = np.maximum(mask, p_mask)
        weld_bead = np.maximum(weld_bead, p_weld)
        rivets = np.maximum(rivets, p_riv)

    return {"mask": mask, "weld": weld_bead, "rivets": rivets, "tone": tone}


def _make_hull(size: int = 1024):
    u, v = core.coords(size)

    # 1. Cozy salvaged patchwork plates with varied overlapping lap thickness
    plates = core.panel_layout(
        size, cols=5, rows=5, bevel_px=4, groove_px=3, sub_prob=0.72, max_depth=2, seed=301
    )
    pid = plates["panel_id"]
    p_tone = core.panel_rand(pid, seed=302, lo=0.0, hi=1.0)
    p_tint = core.panel_rand(pid, seed=303, lo=0.0, hi=1.0)
    p_kind = core.panel_rand(pid, seed=304, lo=0.0, hi=1.0)

    height = plates["height"] * 0.78 + 0.09 * p_tone

    # 2. Welded repair patch squares slapped over older seams
    patches = _welded_repair_patches(size, count=9, seed=305)
    height = core.lerp(height, np.minimum(0.96, height + 0.14), patches["mask"] * 0.88)
    height = core.clamp(height + patches["weld"] * 0.14 + patches["rivets"] * 0.16, 0.0, 1.0)

    # 3. Prominent hand-riveted lap seams + maintenance hatches
    height = core.add_rivets_along_seams(height, plates["edge"], spacing=18, radius=2.4, bump=0.18)
    rivet_rows = core.rivet_grid(size, cols=5, rows=5, inset_px=9.0, spacing_px=20.0, radius=2.3, seed=306)
    hatches = core.add_bolted_hatches(size, pid, count=6, seed=307)
    height = core.lerp(height, height * 0.85 + hatches["height"] * 0.19, hatches["mask"] * 0.80)
    height = core.clamp(
        height - hatches["seam"] * 0.20 + hatches["bolts"] * 0.16 + rivet_rows * 0.13 * (1.0 - plates["seam"]),
        0.0,
        1.0,
    )

    # 4. Crisp 3D cylindrical exterior pipe-clamp / strapping ribs along v=0.25 & v=0.75
    d_pipe1 = np.abs(v - 0.25)
    d_pipe2 = np.abs(v - 0.75)
    d_pipe = np.minimum(d_pipe1, d_pipe2)
    pipe_cyl = np.sqrt(np.maximum(0.0, 1.0 - (d_pipe / 0.012) ** 2))
    pipe_mask = 1.0 - core.smoothstep(0.010, 0.014, d_pipe)
    pipe_shadow = core.smoothstep(0.010, 0.015, v - 0.25) * (1.0 - core.smoothstep(0.018, 0.026, v - 0.25)) + (
        core.smoothstep(0.010, 0.015, v - 0.75) * (1.0 - core.smoothstep(0.018, 0.026, v - 0.75))
    )
    clamp_brackets = (
        (1.0 - core.smoothstep(0.014, 0.019, d_pipe))
        * (1.0 - core.smoothstep(0.08, 0.14, np.abs(np.mod(u * 10.0, 1.0) - 0.5) * 2.0))
    )
    height = core.clamp(height + pipe_cyl * 0.16 + clamp_brackets * 0.08, 0.0, 1.0)

    # 5. Subtle corrugated tin salvaged panels on ~18% of panels
    corrug = core.corrugation(size, freq=44, vertical=True, sharpness=1.6)
    corrug_mask = (p_kind > 0.82).astype(np.float32) * plates["center_mask"] * (1.0 - hatches["mask"]) * (1.0 - patches["mask"])
    height = core.clamp(height + (corrug - 0.5) * 0.10 * corrug_mask, 0.0, 1.0)

    # 6. Weathered brushed sheet metal + paint-peel micro-relief
    brush = core.directional_grain(size, freq_x=64, freq_y=12, octaves=3, seed=308)
    weather = core.fbm(size, base_freq=8, octaves=5, seed=309)
    fine_wear = core.fbm(size, base_freq=24, octaves=3, seed=310)
    height = core.clamp(height + (brush - 0.5) * 0.042 + (weather - 0.5) * 0.036, 0.0, 1.0)

    # 7. Warm sun-baked rust streaks & oil drips flowing downward
    rust_streaks = core.streaks(size, count=88, length_px=165, width_px=5.2, seed=311, downward=True)
    oil_drips = core.streaks(size, count=42, length_px=110, width_px=3.2, seed=312, downward=True)
    chip_mask = core.clamp(
        (plates["edge"] * 0.85 + patches["weld"] * 0.95) * core.smoothstep(0.44, 0.66, fine_wear),
        0.0,
        1.0,
    )

    # --- Albedo (neutral-bright warm patchwork mean ~0.81, floor >= 0.43) ---
    c_cream = core.rgb(0.93, 0.90, 0.83)
    c_warm_tin = core.rgb(0.84, 0.82, 0.77)
    c_faded_cool = core.rgb(0.76, 0.81, 0.84)
    c_patch_lo = core.rgb(0.74, 0.72, 0.68)
    c_patch_hi = core.rgb(0.90, 0.85, 0.76)
    c_bare_metal = core.rgb(0.96, 0.96, 0.94)
    c_rust = core.rgb(0.70, 0.53, 0.41)
    c_seam = core.rgb(0.44, 0.41, 0.38)
    c_pipe_dark = core.rgb(0.62, 0.60, 0.56)
    c_pipe_hi = core.rgb(0.92, 0.90, 0.86)

    albedo = core.mix_rgb(c_warm_tin, c_cream, p_tone)
    albedo = core.mix_rgb(albedo, c_faded_cool, core.smoothstep(0.66, 0.88, p_tint) * 0.58)
    patch_col = core.mix_rgb(c_patch_lo, c_patch_hi, patches["tone"])
    albedo = core.mix_rgb(albedo, patch_col, patches["mask"] * 0.88)
    albedo = albedo * (0.93 + 0.10 * brush[..., None] + 0.08 * (weather[..., None] - 0.5))
    albedo = albedo * (1.0 + (corrug[..., None] - 0.5) * 0.12 * corrug_mask[..., None])
    # 3D shaded pipe-clamp straps with highlight crest & underside shadow
    pipe_col = core.mix_rgb(c_pipe_dark, c_pipe_hi, pipe_cyl)
    albedo = core.mix_rgb(albedo, pipe_col, pipe_mask * 0.88)
    albedo = albedo * (1.0 - core.clamp(pipe_shadow, 0.0, 1.0)[..., None] * 0.24)
    bare_hi = core.clamp(chip_mask + rivet_rows * 0.78 + patches["rivets"] * 0.85 + clamp_brackets * 0.65, 0.0, 1.0)
    albedo = core.mix_rgb(albedo, c_bare_metal, bare_hi * 0.66)
    albedo = core.mix_rgb(albedo, c_rust, core.clamp(rust_streaks * 0.70, 0.0, 0.76))
    albedo = albedo * (1.0 - oil_drips[..., None] * 0.16)
    albedo = core.mix_rgb(albedo, c_seam, core.clamp(plates["seam"] * 0.85 + hatches["seam"] * 0.75, 0.0, 1.0))
    albedo = core.clamp(albedo, 0.43, 0.99)

    # --- Normal & ORM ---
    hull_normal = core.height_to_normal(height, strength=6.4)
    ao = core.height_to_ao(height, radii=(3, 10, 24), strength=1.22, floor=0.40)
    ao = core.clamp(ao - plates["seam"] * 0.16 - hatches["seam"] * 0.14 - core.clamp(pipe_shadow, 0.0, 1.0) * 0.20, 0.39, 1.0)

    roughness = (
        0.64
        + 0.10 * (weather - 0.5)
        + 0.22 * rust_streaks
        - 0.28 * bare_hi
        - 0.24 * oil_drips
        - 0.14 * pipe_cyl
        + 0.16 * plates["seam"]
        + 0.10 * patches["weld"]
    )
    metalness = (
        0.38
        + 0.12 * p_tint
        + 0.44 * bare_hi
        + 0.18 * patches["mask"]
        + 0.34 * pipe_mask
        - 0.30 * rust_streaks
        - 0.25 * plates["seam"]
    )
    hull_orm = core.pack_orm(ao, core.clamp(roughness, 0.22, 0.94), core.clamp(metalness, 0.08, 0.88))
    return core.to_rgb_u8(albedo), hull_normal, hull_orm


def _make_detail_normal(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # 1. Weathered brushed sheet-metal scratches (crisp close-range pop)
    scratch_h = core.directional_grain(size, freq_x=96, freq_y=14, octaves=3, seed=320)
    scratch_d = core.fbm(size, base_freq=(48, 36), octaves=3, seed=321)
    sheet_warp = core.fbm(size, base_freq=8, octaves=3, seed=322)

    # 2. Wavy hand-welded bead ridges along a 2x2 patch grid (away from border pixel 0)
    wobble_x = (core.fbm(size, base_freq=(4, 16), octaves=2, seed=323) - 0.5) * 4.5
    wobble_y = (core.fbm(size, base_freq=(16, 4), octaves=2, seed=324) - 0.5) * 4.5
    gx = np.abs(np.mod(u * 2.0, 1.0) - 0.5) * (size / 2.0) + wobble_x
    gy = np.abs(np.mod(v * 2.0, 1.0) - 0.5) * (size / 2.0) + wobble_y
    weld_x = (1.0 - core.smoothstep(1.5, 5.2, np.abs(gx))) * (0.55 + 0.45 * np.sin(v * math.pi * 2.0 * 44.0))
    weld_y = (1.0 - core.smoothstep(1.5, 5.2, np.abs(gy))) * (0.55 + 0.45 * np.sin(u * math.pi * 2.0 * 44.0))
    weld_ridge = np.maximum(weld_x, weld_y)

    # 3. Hand-peened uneven rivets along seams
    rivets = core.rivet_grid(size, cols=2, rows=2, inset_px=18.0, spacing_px=22.0, radius=3.4, seed=325)

    # 4. Localized salvaged corrugated sheet patches in two diagonal quadrants
    corrug_q1 = (
        core.smoothstep(0.06, 0.11, u) * (1.0 - core.smoothstep(0.42, 0.47, u))
        * core.smoothstep(0.54, 0.59, v) * (1.0 - core.smoothstep(0.90, 0.95, v))
    )
    corrug_q2 = (
        core.smoothstep(0.54, 0.59, u) * (1.0 - core.smoothstep(0.90, 0.95, u))
        * core.smoothstep(0.06, 0.11, v) * (1.0 - core.smoothstep(0.42, 0.47, v))
    )
    corrug = core.corrugation(size, freq=32, vertical=True, sharpness=1.7)

    h = (
        0.52
        + (scratch_h - 0.5) * 0.14
        + (scratch_d - 0.5) * 0.10
        + (sheet_warp - 0.5) * 0.08
        + weld_ridge * 0.30
        + rivets * 0.34
        + (corrug - 0.5) * 0.24 * np.maximum(corrug_q1, corrug_q2)
    )
    return core.height_to_normal(core.clamp(h, 0.0, 1.0), strength=6.6)


def _make_emissive(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # Warm cozy multi-paned homestead cabin windows (10 cols x 8 rows, mean luma ~0.51)
    cols, rows = 10, 8
    lit_mask, room_tone, warmth, frame_mask = core.window_grid(
        size, cols=cols, rows=rows, mullion_x=0.11, mullion_y=0.14, lit_prob=0.90, blind_prob=0.32, seed=330
    )

    gx = u * cols
    gy = v * rows
    ix = np.floor(gx).astype(np.int32) % cols
    iy = np.floor(gy).astype(np.int32) % rows
    fx = (gx - np.floor(gx)).astype(np.float32)
    fy = (gy - np.floor(gy)).astype(np.float32)

    cid = iy * cols + ix + 1
    is_workshop = ((iy == 3) | (iy == 7)).astype(np.float32)
    has_curtain = (core.panel_rand(cid, seed=331) < 0.40).astype(np.float32) * (1.0 - is_workshop)

    # Sleek cabin multi-pane muntin crossbars
    v_muntin_cabin = 1.0 - core.smoothstep(0.018, 0.042, np.abs(fx - 0.5))
    v_muntin_shop = np.maximum(
        1.0 - core.smoothstep(0.016, 0.038, np.abs(fx - 0.35)),
        1.0 - core.smoothstep(0.016, 0.038, np.abs(fx - 0.65)),
    )
    h_muntin = 1.0 - core.smoothstep(0.018, 0.042, np.abs(fy - 0.50))
    muntin = np.maximum(core.lerp(v_muntin_cabin, v_muntin_shop, is_workshop), h_muntin * 0.82)

    # Soft cloth side curtains draping gently inward in upper corners
    curtain_edge = 0.20 + 0.14 * (1.0 - fy)
    curtain_l = 1.0 - core.smoothstep(-0.04, 0.04, fx - curtain_edge)
    curtain_r = 1.0 - core.smoothstep(-0.04, 0.04, (1.0 - fx) - curtain_edge)
    curtain = np.maximum(curtain_l, curtain_r) * has_curtain

    # Warm glowing hanging lantern focal pools inside workshops & cabins
    lantern_d = np.sqrt((fx - 0.5) ** 2 * 3.4 + (fy - 0.38) ** 2 * 4.6)
    lantern_glow = np.exp(-lantern_d * lantern_d * 2.0) * (0.45 + 0.55 * is_workshop)

    c_iron = core.rgb(0.09, 0.08, 0.07)
    c_warm_gold = core.rgb(1.00, 0.90, 0.64)
    c_cream_lamp = core.rgb(1.00, 0.96, 0.84)
    c_hearth = core.rgb(1.00, 0.78, 0.48)
    c_curtain = core.rgb(0.60, 0.45, 0.32)

    pane_col = core.mix_rgb(c_hearth, c_warm_gold, core.smoothstep(0.12, 0.65, warmth))
    pane_col = core.mix_rgb(
        pane_col,
        c_cream_lamp,
        core.clamp(core.smoothstep(0.68, 0.95, warmth) + lantern_glow * 0.72, 0.0, 1.0),
    )

    lum = core.clamp((0.18 + 0.88 * room_tone) * (0.96 + 0.26 * lantern_glow), 0.18, 1.0)
    pane_rgb = pane_col * lum[..., None]
    pane_rgb = core.mix_rgb(pane_rgb, c_curtain * (0.62 + 0.38 * lum[..., None]), curtain * 0.62)

    total_frame = core.clamp(np.maximum(frame_mask, muntin * 0.85), 0.0, 1.0)
    out = core.mix_rgb(pane_rgb, c_iron, total_frame)
    return core.to_rgb_u8(core.clamp(out, 0.07, 1.0))


def _make_glaze(size: int = 512) -> np.ndarray:
    """Curved wrought-iron conservatory greenhouse ribs with lush golden-green foliage inside."""
    u, v = core.coords(size)

    # 1. Lush sunlit botanical foliage & terraced planter beds inside the greenhouse
    f1_a, _, cid_a = core.worley(size, cells=14, jitter=0.92, seed=340)
    f1_b, _, _ = core.worley(size, cells=30, jitter=0.90, seed=341)
    f1_c, _, _ = core.worley(size, cells=54, jitter=0.92, seed=344)
    canopy_fbm = core.fbm(size, base_freq=(10, 12), octaves=4, seed=342)
    leaf_clusters = core.clamp(
        (1.0 - core.smoothstep(0.12, 0.72, f1_a)) * 0.45
        + (1.0 - core.smoothstep(0.10, 0.68, f1_b)) * 0.35
        + (1.0 - core.smoothstep(0.10, 0.62, f1_c)) * 0.20,
        0.0,
        1.0,
    )
    leaf_var = core.panel_rand(cid_a, seed=343, lo=0.0, hi=1.0)

    bay_v = np.mod(v * 2.0, 1.0)
    terrace_bed = core.smoothstep(0.76, 0.80, bay_v) * (1.0 - core.smoothstep(0.92, 0.96, bay_v))
    terrace_lip = core.smoothstep(0.74, 0.76, bay_v) * (1.0 - core.smoothstep(0.78, 0.80, bay_v))
    foliage_density = core.clamp(
        core.smoothstep(0.12, 0.46, bay_v) * (0.65 + 0.55 * canopy_fbm) + leaf_clusters * 0.48,
        0.0,
        1.0,
    )

    c_sun_sky = core.rgb(0.97, 0.95, 0.76)
    c_leaf_deep = core.rgb(0.42, 0.66, 0.34)
    c_leaf_lush = core.rgb(0.68, 0.89, 0.44)
    c_leaf_gold = core.rgb(0.96, 0.95, 0.58)
    c_terrace = core.rgb(0.62, 0.52, 0.38)
    c_terrace_hi = core.rgb(0.80, 0.70, 0.52)

    foliage_col = core.mix_rgb(c_leaf_deep, c_leaf_lush, core.clamp(leaf_clusters * 0.82 + leaf_var * 0.34, 0.0, 1.0))
    foliage_col = core.mix_rgb(foliage_col, c_leaf_gold, core.smoothstep(0.54, 0.92, canopy_fbm * (1.0 - bay_v * 0.55)))
    interior = core.mix_rgb(c_sun_sky, foliage_col, core.clamp(foliage_density * 0.88, 0.0, 1.0))
    interior = core.mix_rgb(interior, c_terrace, terrace_bed * 0.78)
    interior = core.mix_rgb(interior, c_terrace_hi, terrace_lip * 0.72)

    sun_shaft = np.power(0.5 + 0.5 * np.sin((u * 3.0 - v * 1.0) * math.pi * 2.0), 4.0) * 0.32
    glass_hi = core.rgb(1.00, 0.98, 0.88)
    interior = core.mix_rgb(interior, glass_hi, core.clamp(sun_shaft + (1.0 - bay_v) * 0.16, 0.0, 0.55))

    # 2. Curved wrought-iron conservatory ribs, arch spandrels & slender glass muntins
    cols_rib = 4
    fx_rib = np.mod(u * cols_rib, 1.0)
    main_rib = 1.0 - core.smoothstep(0.030, 0.052, np.minimum(fx_rib, 1.0 - fx_rib))
    sub_bar = 1.0 - core.smoothstep(0.014, 0.030, np.abs(np.mod(u * cols_rib * 3.0, 1.0) - 0.5) * 2.0)
    purlin = 1.0 - core.smoothstep(0.016, 0.034, np.abs(np.mod(v * 8.0, 1.0) - 0.5) * 2.0)
    transom = 1.0 - core.smoothstep(0.022, 0.040, np.minimum(bay_v, 1.0 - bay_v))

    ax = (fx_rib - 0.5) * 2.0
    arch_y = 0.24 - 0.18 * np.sqrt(np.maximum(0.0, 1.0 - np.clip(ax * ax, 0.0, 1.0)))
    arch_rib = 1.0 - core.smoothstep(0.014, 0.030, np.abs(bay_v - arch_y))

    iron_heavy = core.clamp(np.maximum.reduce([main_rib, transom, arch_rib * 0.92]), 0.0, 1.0)
    iron_fine = core.clamp(np.maximum(sub_bar * 0.72, purlin * 0.68), 0.0, 1.0)

    c_iron = core.rgb(0.16, 0.16, 0.14)
    c_iron_edge = core.rgb(0.36, 0.34, 0.28)
    out = core.mix_rgb(interior, c_iron_edge, iron_fine * 0.76)
    out = core.mix_rgb(out, c_iron, iron_heavy * 0.94)
    return core.to_rgb_u8(core.clamp(out, 0.12, 0.99))


def generate(out_dir: Path | str) -> Dict[str, Dict[str, float]]:
    """Generate and save all 6 seamless Freehold Compact station texture maps."""
    hull_albedo, hull_normal, hull_orm = _make_hull(1024)
    maps = {
        "hull_albedo": hull_albedo,
        "hull_normal": hull_normal,
        "hull_orm": hull_orm,
        "detail_normal": _make_detail_normal(512),
        "emissive": _make_emissive(512),
        "glaze": _make_glaze(512),
    }
    return core.save_faction_maps(out_dir, maps)
