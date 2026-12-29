"""Veridian Combine station procedural texture set — Corporate Hexagonal Mega-Campus.

Visual charter: docs/FactionExamples/01-veridian-combine-station.png
  - Hull: precision corporate composite plates + geometric hex-grid sub-cladding
    inlays, recessed expansion joints, sleek HVAC ventilation louvers, brushed
    anodized titanium grain, pale structural trim lines, micro-stenciled panel
    markers, clean minimal orbital wear.
  - Detail normal: fine precision hex micro-tiling, flush countersunk torx
    fasteners, fine brushed anodized grain, crisp micro-seams.
  - Emissive: crisp multi-story horizontal corporate office decks, glowing
    mint/white/warm-amber survey holo-screens, recessed muntin columns, clean blinds.
  - Glaze: hexagonal emerald-tinted solar-collector glass mullions with deep
    recessed photovoltaic cell sub-grid & metallic frame nodes.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict

import numpy as np

from . import core


def _panel_mask_from_overlap(panel_id: np.ndarray, feature_mask: np.ndarray) -> np.ndarray:
    """Return float32 mask of entire panels that overlap `feature_mask > 0.2`."""
    hit_ids = np.unique(panel_id[feature_mask > 0.2])
    hit_ids = hit_ids[hit_ids > 0]
    if len(hit_ids) == 0:
        return np.zeros(panel_id.shape, dtype=np.float32)
    return np.isin(panel_id, hit_ids).astype(np.float32)


def _make_hull(size: int = 1024):
    u, v = core.coords(size)

    # 1. Precision corporate composite plate grid
    plates = core.panel_layout(
        size, cols=4, rows=4, bevel_px=6, groove_px=4, sub_prob=0.58, max_depth=2, seed=101
    )
    pid = plates["panel_id"]
    p_tone = core.panel_rand(pid, seed=103, lo=0.0, hi=1.0)
    p_kind = core.panel_rand(pid, seed=104, lo=0.0, hi=1.0)
    p_orient = core.panel_rand(pid, seed=105, lo=0.0, hi=1.0)

    height = plates["height"].copy()

    # 2. Flush precision corporate service hatches (tracked per-panel to avoid feature collisions)
    hatches = core.add_bolted_hatches(size, pid, count=5, seed=107)
    has_hatch_panel = _panel_mask_from_overlap(pid, hatches["mask"])

    # 3. Geometric hex-grid sub-cladding recessed into clean composite tech-panels (never under hatches!)
    hex_sub = core.hex_layout(size, cols=16, bevel_px=2, groove_px=2, seed=106)
    hex_panel_mask = (
        ((p_kind > 0.54) & (p_kind <= 0.84)).astype(np.float32)
        * plates["center_mask"]
        * (1.0 - has_hatch_panel)
    )
    hex_inlay_h = height - 0.068 * hex_sub["seam"] - 0.036 * (1.0 - hex_sub["height"])
    height = core.lerp(height, hex_inlay_h, hex_panel_mask * 0.94)

    # 4. Sleek ventilation louver banks on HVAC panels (never colliding with hatches)
    fx, fy = plates["fx"], plates["fy"]
    louver_box = (
        core.smoothstep(0.16, 0.20, fx)
        * (1.0 - core.smoothstep(0.80, 0.84, fx))
        * core.smoothstep(0.22, 0.27, fy)
        * (1.0 - core.smoothstep(0.73, 0.78, fy))
    )
    louver_frame = (
        core.smoothstep(0.13, 0.16, fx)
        * (1.0 - core.smoothstep(0.84, 0.87, fx))
        * core.smoothstep(0.18, 0.22, fy)
        * (1.0 - core.smoothstep(0.78, 0.82, fy))
    ) - louver_box
    louver_sel = (p_kind > 0.84).astype(np.float32) * plates["center_mask"] * (1.0 - has_hatch_panel)
    louver_mask = louver_box * louver_sel
    louver_bezel = core.clamp(louver_frame, 0.0, 1.0) * louver_sel
    height = core.clamp(height + louver_bezel * 0.055, 0.0, 1.0)
    height = core.add_louvers(height, louver_mask, pitch_px=7, depth=0.38, vertical=False)

    # Apply service hatch relief cleanly
    height = core.lerp(height, height * 0.86 + hatches["height"] * 0.16, hatches["mask"] * 0.80)
    height = core.clamp(height - hatches["seam"] * 0.22 - hatches["bolts"] * 0.11, 0.0, 1.0)

    # 5. Pale precision hairline expansion trim channels just inside panel borders
    inner_border = (
        (
            core.smoothstep(0.055, 0.065, np.minimum(fx, 1.0 - fx))
            * (1.0 - core.smoothstep(0.072, 0.082, np.minimum(fx, 1.0 - fx)))
        )
        + (
            core.smoothstep(0.055, 0.065, np.minimum(fy, 1.0 - fy))
            * (1.0 - core.smoothstep(0.072, 0.082, np.minimum(fy, 1.0 - fy)))
        )
    )
    inner_trim = core.clamp(inner_border, 0.0, 1.0) * plates["center_mask"] * (1.0 - louver_sel)
    height = core.clamp(height - inner_trim * 0.055, 0.0, 1.0)

    # 6. Fine anisotropic brushed titanium grain (alternating H/V per plate)
    grain_h = core.directional_grain(size, freq_x=96, freq_y=8, octaves=3, seed=108)
    grain_v = core.directional_grain(size, freq_x=8, freq_y=96, octaves=3, seed=109)
    grain = np.where(p_orient > 0.5, grain_h, grain_v)
    micro_tex = core.fbm(size, base_freq=24, octaves=3, seed=110)
    height = core.clamp(height + (grain - 0.5) * 0.040 + (micro_tex - 0.5) * 0.022, 0.0, 1.0)

    # 7. Crisp corporate micro-stenciled panel markers & emerald registration accents
    reg_bar_zone = (
        core.smoothstep(0.11, 0.12, fx)
        * (1.0 - core.smoothstep(0.28, 0.29, fx))
        * core.smoothstep(0.11, 0.12, fy)
        * (1.0 - core.smoothstep(0.145, 0.155, fy))
    )
    bar_code = (np.sin(fx * 210.0 + p_tone * 19.0) > -0.15).astype(np.float32)
    stencil_mask = (
        reg_bar_zone
        * bar_code
        * (p_kind <= 0.54).astype(np.float32)
        * plates["center_mask"]
        * (1.0 - has_hatch_panel)
    )
    idx_stripe = (
        core.smoothstep(0.12, 0.13, fx)
        * (1.0 - core.smoothstep(0.46, 0.47, fx))
        * core.smoothstep(0.84, 0.85, fy)
        * (1.0 - core.smoothstep(0.875, 0.885, fy))
        * (p_tone > 0.58).astype(np.float32)
        * plates["center_mask"]
        * (1.0 - louver_sel)
        * (1.0 - has_hatch_panel)
    )

    # Minimal clean orbital weathering wisps
    light_streaks = core.streaks(size, count=22, length_px=90, width_px=3.8, seed=111, downward=True)
    dust = core.fbm(size, base_freq=8, octaves=4, seed=112)

    # --- Albedo (neutral-bright precision modulation mean ~0.83, floor >= 0.44) ---
    c_plate_lo = core.rgb(0.75, 0.79, 0.80)
    c_plate_hi = core.rgb(0.89, 0.92, 0.92)
    c_hex_tint = core.rgb(0.78, 0.85, 0.83)
    c_trim = core.rgb(0.95, 0.98, 0.97)
    c_emerald_acc = core.rgb(0.72, 0.94, 0.86)
    c_seam = core.rgb(0.45, 0.50, 0.52)
    c_louver_dk = core.rgb(0.46, 0.52, 0.54)

    albedo = core.mix_rgb(c_plate_lo, c_plate_hi, p_tone)
    albedo = core.mix_rgb(albedo, c_hex_tint, hex_panel_mask * 0.48)
    albedo = albedo * (0.95 + 0.09 * grain[..., None] + 0.04 * (dust[..., None] - 0.5))
    albedo = core.mix_rgb(albedo, c_trim, core.clamp(plates["edge"] * 0.72 + louver_bezel * 0.70, 0.0, 1.0))
    albedo = core.mix_rgb(albedo, c_trim, stencil_mask * 0.75)
    albedo = core.mix_rgb(albedo, c_emerald_acc, idx_stripe * 0.72)
    albedo = core.mix_rgb(albedo, c_seam, core.clamp(hex_sub["seam"] * hex_panel_mask * 0.65, 0.0, 1.0))
    albedo = core.mix_rgb(albedo, c_seam, core.clamp(inner_trim * 0.52 + hatches["seam"] * 0.68, 0.0, 1.0))
    louver_slat = core.louver_pattern(size, pitch_px=7, vertical=False)
    albedo = core.mix_rgb(albedo, c_louver_dk, louver_mask * (1.0 - louver_slat * 0.62) * 0.84)
    albedo = core.mix_rgb(albedo, c_seam, core.clamp(plates["seam"] * 0.88, 0.0, 1.0))
    albedo = albedo * (1.0 - light_streaks[..., None] * 0.08)
    albedo = core.clamp(albedo, 0.44, 0.99)

    # --- Normal & ORM ---
    hull_normal = core.height_to_normal(height, strength=6.6)
    ao = core.height_to_ao(height, radii=(3, 9, 22), strength=1.22, floor=0.40)
    ao = core.clamp(ao - louver_mask * (1.0 - louver_slat) * 0.18 - plates["seam"] * 0.14, 0.38, 1.0)

    roughness = (
        0.34
        + 0.09 * (1.0 - p_tone)
        + 0.06 * (grain - 0.5)
        - 0.12 * plates["edge"]
        - 0.08 * louver_bezel
        + 0.24 * plates["seam"]
        + 0.16 * hex_sub["seam"] * hex_panel_mask
        + 0.14 * light_streaks
        + 0.08 * stencil_mask
    )
    metalness = (
        0.72
        + 0.10 * p_tone
        + 0.15 * plates["edge"]
        + 0.10 * louver_bezel
        - 0.48 * plates["seam"]
        - 0.28 * hex_sub["seam"] * hex_panel_mask
        - 0.18 * stencil_mask
        - 0.12 * light_streaks
    )
    hull_orm = core.pack_orm(ao, core.clamp(roughness, 0.18, 0.84), core.clamp(metalness, 0.14, 0.92))
    return core.to_rgb_u8(albedo), hull_normal, hull_orm


def _make_detail_normal(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # Fine precision hex micro-tiling
    hex_m = core.hex_layout(size, cols=16, bevel_px=2, groove_px=1, seed=120)

    # Fine brushed anodized grain + faint perpendicular cross-polish
    brush_x = core.directional_grain(size, freq_x=128, freq_y=12, octaves=3, seed=121)
    brush_y = core.directional_grain(size, freq_x=12, freq_y=128, octaves=2, seed=122)
    micro_noise = core.fbm(size, base_freq=32, octaves=3, seed=123)

    # Crisp hairline sub-panel seams centered inside cells (away from pixel 0 for clean wrap diff)
    gx = np.abs(np.mod(u * 4.0, 1.0) - 0.5) * (size / 4.0)
    gy = np.abs(np.mod(v * 4.0, 1.0) - 0.5) * (size / 4.0)
    micro_seam = np.maximum(1.0 - core.smoothstep(0.6, 2.0, gx), 1.0 - core.smoothstep(0.6, 2.0, gy))

    # Flush countersunk Torx fasteners on an 8x8 periodic lattice
    step = size / 8.0
    px = (np.arange(size, dtype=np.float32) + 0.5)[None, :]
    py = (np.arange(size, dtype=np.float32) + 0.5)[:, None]
    dx = np.mod(px, step) - step * 0.5
    dy = np.mod(py, step) - step * 0.5
    r = np.sqrt(dx * dx + dy * dy)
    ang = np.arctan2(dy, dx)
    countersink = 1.0 - core.smoothstep(3.2, 4.8, r)
    head_ring = core.smoothstep(2.1, 3.0, r) * (1.0 - core.smoothstep(3.4, 4.4, r))
    star_r = 1.55 + 0.38 * np.cos(ang * 6.0)
    torx_socket = 1.0 - core.smoothstep(-0.4, 0.4, r - star_r)
    fastener_h = -0.18 * countersink + 0.16 * head_ring - 0.26 * torx_socket

    h = (
        0.55
        + 0.14 * hex_m["height"]
        - 0.16 * hex_m["seam"]
        - 0.24 * micro_seam
        + fastener_h
        + (brush_x - 0.5) * 0.11
        + (brush_y - 0.5) * 0.035
        + (micro_noise - 0.5) * 0.045
    )
    return core.height_to_normal(core.clamp(h, 0.0, 1.0), strength=5.4)


def _make_emissive(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # Crisp multi-story horizontal corporate office decks (18 bays x 10 floors, mean luma ~0.52)
    lit_mask, room_tone, warmth, frame_mask = core.window_grid(
        size, cols=18, rows=10, mullion_x=0.09, mullion_y=0.17, lit_prob=0.90, blind_prob=0.34, seed=130
    )

    # Structural column piers every 3rd window bay + floor slab bands (sleek & crisp)
    pier_u = np.abs(np.mod(u * 6.0 + 0.5, 1.0) - 0.5)
    pier = 1.0 - core.smoothstep(0.022, 0.038, pier_u)
    floor_v = np.abs(np.mod(v * 5.0 + 0.5, 1.0) - 0.5)
    floor_slab = 1.0 - core.smoothstep(0.028, 0.048, floor_v)

    # Glowing ceiling strips & survey holo-screens inside corporate offices
    fy = np.mod(v * 10.0, 1.0)
    fx = np.mod(u * 18.0, 1.0)
    ceiling_led = core.smoothstep(0.11, 0.18, fy) * (1.0 - core.smoothstep(0.22, 0.34, fy))
    holo_screen = (
        core.smoothstep(0.45, 0.51, fy)
        * (1.0 - core.smoothstep(0.70, 0.76, fy))
        * core.smoothstep(0.24, 0.30, fx)
        * (1.0 - core.smoothstep(0.70, 0.76, fx))
        * (warmth > 0.62).astype(np.float32)
    )
    fine_noise = core.fbm(size, base_freq=(36, 20), octaves=2, seed=131)

    c_mint_hi = core.rgb(0.88, 1.00, 0.96)
    c_white_hi = core.rgb(0.97, 1.00, 0.99)
    c_amber_holo = core.rgb(1.00, 0.92, 0.74)
    c_mullion = core.rgb(0.10, 0.14, 0.15)
    c_pier = core.rgb(0.07, 0.10, 0.11)

    pane_col = core.mix_rgb(c_mint_hi, c_white_hi, core.smoothstep(0.2, 0.72, warmth))
    pane_col = core.mix_rgb(pane_col, c_amber_holo, core.smoothstep(0.75, 0.92, warmth) * 0.75)
    pane_lum = core.clamp(
        (0.14 + 0.92 * room_tone) * (0.98 + 0.16 * ceiling_led + 0.18 * holo_screen + 0.07 * (fine_noise - 0.5)),
        0.16,
        1.0,
    )
    pane_rgb = pane_col * pane_lum[..., None]

    out = core.mix_rgb(pane_rgb, c_mullion, frame_mask)
    out = core.mix_rgb(out, c_pier, np.maximum(pier, floor_slab) * 0.92)
    return core.to_rgb_u8(core.clamp(out, 0.07, 1.0))


def _make_glaze(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # Iconic hexagonal emerald-tinted solar-collector glass mullions
    hx = core.hex_layout(size, cols=6, bevel_px=4, groove_px=4, seed=140)
    cell_r = core.panel_rand(hx["cell_id"], seed=141, lo=0.0, hi=1.0)

    # Deep recessed photovoltaic cell sub-grid inside each hex pane
    pv_x = 1.0 - core.smoothstep(0.03, 0.09, np.abs(np.mod(u * 48.0, 1.0) - 0.5) * 2.0)
    pv_y = 1.0 - core.smoothstep(0.03, 0.09, np.abs(np.mod(v * 48.0, 1.0) - 0.5) * 2.0)
    pv_bus = 1.0 - core.smoothstep(0.018, 0.045, np.abs(np.mod(u * 12.0, 1.0) - 0.5) * 2.0)
    pv_grid = core.clamp(np.maximum(pv_x * 0.55, pv_y * 0.45) + pv_bus * 0.65, 0.0, 1.0)

    # Angled orbital glass specular reflection band & internal silicon depth
    refl_wave = 0.5 + 0.5 * np.sin((u * 2.0 + v * 1.0) * math.pi * 2.0 + cell_r * 2.2)
    refl_sheen = np.power(refl_wave, 2.2) * 0.35 + (1.0 - hx["dist"]) * 0.22
    glass_noise = core.fbm(size, base_freq=12, octaves=3, seed=142)

    node_glow = hx["edge"] * core.smoothstep(0.78, 0.96, hx["dist"])

    c_glass_deep = core.rgb(0.46, 0.78, 0.72)
    c_glass_hi = core.rgb(0.78, 0.98, 0.93)
    c_pv_line = core.rgb(0.30, 0.52, 0.48)
    c_frame = core.rgb(0.16, 0.22, 0.24)
    c_node = core.rgb(0.70, 0.82, 0.80)

    pane = core.mix_rgb(
        c_glass_deep,
        c_glass_hi,
        core.clamp(0.32 + refl_sheen + 0.20 * cell_r + 0.10 * (glass_noise - 0.5), 0.0, 1.0),
    )
    pane = core.mix_rgb(pane, c_pv_line, pv_grid * 0.48)
    out = core.mix_rgb(pane, c_frame, core.clamp(hx["seam"] * 0.95 + hx["edge"] * 0.42, 0.0, 1.0))
    out = core.mix_rgb(out, c_node, core.clamp(node_glow * 0.78, 0.0, 1.0))
    return core.to_rgb_u8(core.clamp(out, 0.12, 0.99))


def generate(out_dir: Path | str) -> Dict[str, Dict[str, float]]:
    """Generate and save all 6 seamless Veridian Combine station texture maps."""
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
