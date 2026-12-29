"""Independent (Drifters) station procedural texture set — Shipbreaker & ISO Scrapyard.

Aesthetic charter: scripts/station_builders/independent.py & scripts/ship_skins/independent.py
  - Hull: deep corrugated ISO shipping-container ribbing mixed with mismatched
    salvaged hull patch panels, bolted access doors, heavy dockyard rust streaks,
    chipped paint edges & faded cargo stencil bars.
  - Detail normal: fine corrugated sheet seams, scuffed galvanized metal grain,
    mismatched rivets & weld beads.
  - Emissive: salvaged cobbled portholes & rectangular deck windows with uneven
    warm-amber/cool-white lighting, metal safety grates & cargo bay marker strips.
  - Glaze: wire-reinforced smoked commercial glass with bolted utilitarian steel
    window mullions.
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

    # 1. Mismatched ISO container & salvaged ship-plate mosaic
    plates = core.panel_layout(
        size, cols=4, rows=4, bevel_px=5, groove_px=4, sub_prob=0.64, max_depth=2, seed=601
    )
    pid = plates["panel_id"]
    p_tone = core.panel_rand(pid, seed=602, lo=0.0, hi=1.0)
    p_kind = core.panel_rand(pid, seed=603, lo=0.0, hi=1.0)
    p_tint = core.panel_rand(pid, seed=604, lo=0.0, hi=1.0)
    fx, fy = plates["fx"], plates["fy"]

    height = plates["height"] * 0.78 + 0.06 * p_tone

    # 2. Deep corrugated ISO shipping-container ribbing framed inside steel corner rails
    inner_iso_box = (
        core.smoothstep(0.08, 0.11, fx)
        * (1.0 - core.smoothstep(0.89, 0.92, fx))
        * core.smoothstep(0.11, 0.14, fy)
        * (1.0 - core.smoothstep(0.86, 0.89, fy))
    )
    iso_vert_mask = (p_kind < 0.54).astype(np.float32) * inner_iso_box
    iso_horiz_mask = ((p_kind >= 0.54) & (p_kind < 0.70)).astype(np.float32) * inner_iso_box
    corrug_v = core.corrugation(size, freq=48, vertical=True, sharpness=2.0)
    corrug_h = core.corrugation(size, freq=48, vertical=False, sharpness=2.0)
    corrug_combined = iso_vert_mask * (corrug_v - 0.5) + iso_horiz_mask * (corrug_h - 0.5)
    iso_any = core.clamp(iso_vert_mask + iso_horiz_mask, 0.0, 1.0)
    height = core.clamp(height - iso_any * 0.05 + corrug_combined * 0.24, 0.0, 1.0)

    # 3. Salvaged hull patch plates with bolted access doors & louver vents (collision-free!)
    salvage_sel = (p_kind >= 0.70).astype(np.float32)
    hatches = core.add_bolted_hatches(size, pid, count=7, seed=605)
    hatch_m = hatches["mask"] * salvage_sel
    has_hatch_panel = _panel_mask_from_overlap(pid, hatch_m)
    height = core.lerp(height, height * 0.86 + hatches["height"] * 0.17, hatch_m * 0.84)
    height = core.clamp(height - hatches["seam"] * salvage_sel * 0.22 + hatches["bolts"] * salvage_sel * 0.16, 0.0, 1.0)

    louver_box = (
        core.smoothstep(0.20, 0.24, fx)
        * (1.0 - core.smoothstep(0.76, 0.80, fx))
        * core.smoothstep(0.24, 0.28, fy)
        * (1.0 - core.smoothstep(0.72, 0.76, fy))
    )
    louver_mask = louver_box * (p_kind >= 0.86).astype(np.float32) * (1.0 - has_hatch_panel)
    height = core.add_louvers(height, louver_mask, pitch_px=7, depth=0.38, vertical=False)

    # Mismatched perimeter rivets & bolted container corner locks
    height = core.add_rivets_along_seams(height, plates["edge"], spacing=20, radius=2.4, bump=0.17)
    rivets = core.rivet_grid(size, cols=4, rows=4, inset_px=10.0, spacing_px=26.0, radius=2.3, seed=606)
    height = core.clamp(height + rivets * 0.13 * (1.0 - plates["seam"]), 0.0, 1.0)

    # 4. Faded stenciled cargo ID bars & shipping-line stripes
    stencil_strip = (
        core.smoothstep(0.14, 0.15, fx)
        * (1.0 - core.smoothstep(0.56, 0.57, fx))
        * core.smoothstep(0.18, 0.19, fy)
        * (1.0 - core.smoothstep(0.24, 0.25, fy))
        * (np.sin(fx * 170.0 + p_tone * 23.0) > -0.10).astype(np.float32)
        * (p_tone > 0.35).astype(np.float32)
        * (1.0 - has_hatch_panel)
        * (1.0 - louver_mask)
    )
    cargo_twin_line = (
        (
            core.smoothstep(0.77, 0.78, fy) * (1.0 - core.smoothstep(0.80, 0.81, fy))
            + core.smoothstep(0.82, 0.83, fy) * (1.0 - core.smoothstep(0.85, 0.86, fy))
        )
        * core.smoothstep(0.12, 0.14, fx)
        * (1.0 - core.smoothstep(0.86, 0.88, fx))
        * (p_tint > 0.55).astype(np.float32)
        * (1.0 - has_hatch_panel)
        * (1.0 - louver_mask)
    )

    # 5. Scuffed galvanized metal grain, chipped paint edges & heavy dockyard rust streaks
    scuff_grain = core.directional_grain(size, freq_x=64, freq_y=14, octaves=3, seed=607)
    paint_chip_n = core.fbm(size, base_freq=20, octaves=4, seed=608)
    weather = core.fbm(size, base_freq=8, octaves=4, seed=609)
    height = core.clamp(height + (scuff_grain - 0.5) * 0.044 + (weather - 0.5) * 0.032, 0.0, 1.0)

    rust_streaks = core.streaks(size, count=90, length_px=175, width_px=5.5, seed=610, downward=True)
    rib_crest = core.clamp(
        iso_vert_mask * core.smoothstep(0.78, 0.96, corrug_v) + iso_horiz_mask * core.smoothstep(0.78, 0.96, corrug_h),
        0.0,
        1.0,
    )
    chip_mask = core.clamp((plates["edge"] * 0.90 + rib_crest * 0.74) * core.smoothstep(0.45, 0.68, paint_chip_n), 0.0, 1.0)
    stencil_distress = 1.0 - core.smoothstep(0.54, 0.74, paint_chip_n) * 0.70

    # --- Albedo (neutral-bright secondhand scrapyard modulation mean ~0.80, floor >= 0.44) ---
    c_gray_lo = core.rgb(0.74, 0.76, 0.78)
    c_gray_hi = core.rgb(0.89, 0.90, 0.90)
    c_warm_cargo = core.rgb(0.90, 0.85, 0.77)
    c_slate_salv = core.rgb(0.78, 0.83, 0.88)
    c_stencil = core.rgb(0.96, 0.95, 0.91)
    c_galv_bare = core.rgb(0.95, 0.96, 0.97)
    c_rust = core.rgb(0.70, 0.52, 0.41)
    c_seam = core.rgb(0.44, 0.44, 0.45)

    albedo = core.mix_rgb(c_gray_lo, c_gray_hi, p_tone)
    albedo = core.mix_rgb(albedo, c_warm_cargo, core.smoothstep(0.32, 0.65, p_tint) * 0.44)
    albedo = core.mix_rgb(albedo, c_slate_salv, core.smoothstep(0.72, 0.92, p_tint) * 0.48)
    albedo = albedo * (0.93 + 0.10 * scuff_grain[..., None] + 0.06 * (weather[..., None] - 0.5))
    albedo = albedo * (1.0 + corrug_combined[..., None] * 0.20)
    stencil_all = core.clamp(stencil_strip + cargo_twin_line, 0.0, 1.0) * stencil_distress
    albedo = core.mix_rgb(albedo, c_stencil, stencil_all * 0.76)
    bare_hi = core.clamp(chip_mask + rivets * 0.68 + hatches["bolts"] * salvage_sel * 0.78, 0.0, 1.0)
    albedo = core.mix_rgb(albedo, c_galv_bare, bare_hi * 0.66)
    albedo = core.mix_rgb(albedo, c_rust, core.clamp(rust_streaks * 0.70, 0.0, 0.76))
    louver_slat = core.louver_pattern(size, pitch_px=7, vertical=False)
    albedo = core.mix_rgb(albedo, c_seam, louver_mask * (1.0 - louver_slat * 0.58) * 0.84)
    albedo = core.mix_rgb(albedo, c_seam, core.clamp(plates["seam"] * 0.88 + hatches["seam"] * salvage_sel * 0.78, 0.0, 1.0))
    albedo = core.clamp(albedo, 0.44, 0.99)

    # --- Normal & ORM ---
    hull_normal = core.height_to_normal(height, strength=6.6)
    ao = core.height_to_ao(height, radii=(3, 10, 24), strength=1.24, floor=0.38)
    ao = core.clamp(
        ao - plates["seam"] * 0.18 - iso_any * (0.5 - np.abs(corrug_combined)) * 0.06 - louver_mask * (1.0 - louver_slat) * 0.18,
        0.38,
        1.0,
    )

    roughness = (
        0.64
        + 0.10 * (weather - 0.5)
        + 0.24 * rust_streaks
        - 0.28 * bare_hi
        + 0.16 * plates["seam"]
        + 0.08 * stencil_all
    )
    metalness = (
        0.38
        + 0.10 * p_tone
        + 0.46 * bare_hi
        - 0.30 * rust_streaks
        - 0.26 * plates["seam"]
        - 0.16 * stencil_all
    )
    hull_orm = core.pack_orm(ao, core.clamp(roughness, 0.24, 0.94), core.clamp(metalness, 0.08, 0.88))
    return core.to_rgb_u8(albedo), hull_normal, hull_orm


def _make_detail_normal(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # 1. Scuffed galvanized spangle-metal grain
    _, _, spangle_id = core.worley(size, cells=38, jitter=0.92, seed=620)
    spangle = core.panel_rand(spangle_id, seed=621, lo=0.0, hi=1.0)
    scuffs_h = core.directional_grain(size, freq_x=96, freq_y=14, octaves=3, seed=622)
    scuffs_v = core.directional_grain(size, freq_x=14, freq_y=96, octaves=2, seed=623)

    # 2. Fine corrugated sheet micro-ribs across upper & lower offset bands
    corrug_band1 = core.smoothstep(0.05, 0.09, v) * (1.0 - core.smoothstep(0.42, 0.46, v))
    corrug_band2 = core.smoothstep(0.55, 0.59, v) * (1.0 - core.smoothstep(0.91, 0.95, v)) * (
        core.smoothstep(0.54, 0.58, u) * (1.0 - core.smoothstep(0.92, 0.96, u))
    )
    micro_corrug_v = core.corrugation(size, freq=36, vertical=True, sharpness=1.9)
    micro_corrug_h = core.corrugation(size, freq=36, vertical=False, sharpness=1.9)

    # 3. Chunky repair weld beads & mismatched rivets (centered cleanly away from pixel 0)
    gx = np.abs(np.mod(u * 2.0, 1.0) - 0.5) * (size / 2.0)
    gy = np.abs(np.mod(v * 2.0, 1.0) - 0.5) * (size / 2.0)
    weld = np.maximum(
        (1.0 - core.smoothstep(1.5, 5.2, gx)) * (0.55 + 0.45 * np.sin(v * math.pi * 2.0 * 42.0)),
        (1.0 - core.smoothstep(1.5, 5.2, gy)) * (0.55 + 0.45 * np.sin(u * math.pi * 2.0 * 42.0)),
    )
    rivets = core.rivet_grid(size, cols=2, rows=2, inset_px=18.0, spacing_px=24.0, radius=3.3, seed=624)

    h = (
        0.50
        + (spangle - 0.5) * 0.08
        + (scuffs_h - 0.5) * 0.12
        + (scuffs_v - 0.5) * 0.07
        + (micro_corrug_v - 0.5) * 0.26 * corrug_band1
        + (micro_corrug_h - 0.5) * 0.24 * corrug_band2
        + weld * 0.28
        + rivets * 0.34
    )
    return core.height_to_normal(core.clamp(h, 0.0, 1.0), strength=6.2)


def _make_emissive(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # Salvaged cobbled mix of marine portholes, rectangular deck windows & cargo markers (mean luma ~0.50)
    cols, rows = 8, 6
    gx = u * cols
    gy = v * rows
    ix = np.floor(gx).astype(np.int32) % cols
    iy = np.floor(gy).astype(np.int32) % rows
    fx = (gx - np.floor(gx)).astype(np.float32)
    fy = (gy - np.floor(gy)).astype(np.float32)

    cid = iy * cols + ix + 1
    lit = (core.panel_rand(cid, seed=630) < 0.90).astype(np.float32)
    tone = core.panel_rand(cid, seed=631, lo=0.78, hi=1.0)
    temp = core.panel_rand(cid, seed=632, lo=0.0, hi=1.0)
    is_porthole = ((iy % 2) == 0).astype(np.float32)
    has_grate = (core.panel_rand(cid, seed=633) < 0.45).astype(np.float32)

    # Large stadium / rounded-rectangular salvaged ship portholes on even rows
    px = (fx - 0.5) * 1.05
    py = (fy - 0.5) * 1.0
    qx = np.maximum(0.0, np.abs(px) - 0.17)
    port_r = np.sqrt(qx * qx + py * py)
    port_open = 1.0 - core.smoothstep(0.29, 0.33, port_r)
    port_bezel = (1.0 - core.smoothstep(0.37, 0.41, port_r)) * (1.0 - port_open)
    port_bar = np.maximum(
        1.0 - core.smoothstep(0.022, 0.048, np.abs(fx - 0.5)),
        1.0 - core.smoothstep(0.022, 0.048, np.abs(fy - 0.5)),
    ) * has_grate

    # Generous cobbled rectangular freight-deck windows on odd rows
    rect_open = (
        core.smoothstep(0.06, 0.10, fx)
        * (1.0 - core.smoothstep(0.90, 0.94, fx))
        * core.smoothstep(0.09, 0.14, fy)
        * (1.0 - core.smoothstep(0.81, 0.86, fy))
    )
    rect_grate = (1.0 - core.smoothstep(0.045, 0.10, np.abs(np.mod(fx * 4.0, 1.0) - 0.5) * 2.0)) * has_grate
    rect_mullion = 1.0 - core.smoothstep(0.022, 0.045, np.abs(fy - 0.49))
    rect_mask = rect_open * (1.0 - np.maximum(rect_grate * 0.65, rect_mullion * 0.78))

    pane_open = core.lerp(rect_mask, port_open * (1.0 - port_bar * 0.70), is_porthole)

    # Glowing cargo-bay alignment marker strips along bottom ledge of odd rows
    marker_strip = (
        (1.0 - is_porthole)
        * core.smoothstep(0.88, 0.90, fy)
        * (1.0 - core.smoothstep(0.96, 0.98, fy))
        * core.smoothstep(0.11, 0.17, np.abs(np.mod(fx * 2.0, 1.0) - 0.5) * 2.0)
    )

    room_grad = 0.88 + 0.22 * (1.0 - fy) * (0.88 + 0.12 * np.sin(fx * math.pi))
    lum = core.clamp(core.lerp(0.20, tone * room_grad, lit), 0.14, 1.0)

    c_steel_dk = core.rgb(0.09, 0.10, 0.11)
    c_bezel = core.rgb(0.18, 0.19, 0.20)
    c_amber = core.rgb(1.00, 0.88, 0.62)
    c_warm_wh = core.rgb(1.00, 0.96, 0.84)
    c_fluor = core.rgb(0.86, 0.96, 1.00)
    c_marker = core.rgb(1.00, 0.82, 0.46)

    col_win = core.mix_rgb(c_amber, c_warm_wh, core.smoothstep(0.22, 0.62, temp))
    col_win = core.mix_rgb(col_win, c_fluor, core.smoothstep(0.66, 0.88, temp) * 0.85)

    out = core.mix_rgb(c_steel_dk, c_bezel, port_bezel * is_porthole * 0.75)
    out = core.mix_rgb(out, col_win * lum[..., None], pane_open)
    out = core.mix_rgb(out, c_marker, marker_strip * 0.88)
    return core.to_rgb_u8(core.clamp(out, 0.07, 1.0))


def _make_glaze(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # Wire-reinforced smoked commercial glass with bolted utilitarian steel window mullions (4 x 4)
    cols, rows = 4, 4
    gx = u * cols
    gy = v * rows
    ix = np.floor(gx).astype(np.int32) % cols
    iy = np.floor(gy).astype(np.int32) % rows
    fx = (gx - np.floor(gx)).astype(np.float32)
    fy = (gy - np.floor(gy)).astype(np.float32)

    mul_x = 1.0 - core.smoothstep(0.050, 0.078, np.minimum(fx, 1.0 - fx))
    mul_y = 1.0 - core.smoothstep(0.050, 0.078, np.minimum(fy, 1.0 - fy))
    sub_v = 1.0 - core.smoothstep(0.020, 0.040, np.abs(fx - 0.5))
    frame = core.clamp(np.maximum.reduce([mul_x, mul_y, sub_v * 0.78]), 0.0, 1.0)
    bolts = core.rivet_grid(size, cols=cols, rows=rows, inset_px=5.0, spacing_px=26.0, radius=2.0, seed=640)

    wx = 1.0 - core.smoothstep(0.04, 0.10, np.abs(np.mod(u * 40.0, 1.0) - 0.5) * 2.0)
    wy = 1.0 - core.smoothstep(0.04, 0.10, np.abs(np.mod(v * 40.0, 1.0) - 0.5) * 2.0)
    wire = np.maximum(wx, wy)

    cid = iy * cols + ix + 1
    pane_var = core.panel_rand(cid, seed=641, lo=0.0, hi=1.0)
    sill_grime = core.smoothstep(0.70, 0.94, fy) * (0.45 + 0.55 * core.fbm(size, base_freq=14, octaves=3, seed=642))
    refl = np.power(0.5 + 0.5 * np.sin((u * 2.0 + v * 1.0 + pane_var * 0.5) * math.pi * 2.0), 3.0)

    c_glass_lo = core.rgb(0.50, 0.58, 0.64)
    c_glass_hi = core.rgb(0.82, 0.89, 0.93)
    c_wire = core.rgb(0.28, 0.32, 0.34)
    c_grime = core.rgb(0.40, 0.38, 0.35)
    c_steel = core.rgb(0.15, 0.17, 0.19)
    c_bolt = core.rgb(0.48, 0.50, 0.52)

    pane = core.mix_rgb(c_glass_lo, c_glass_hi, core.clamp(0.30 + 0.22 * pane_var + 0.45 * refl, 0.0, 1.0))
    pane = core.mix_rgb(pane, c_wire, wire * 0.48)
    pane = core.mix_rgb(pane, c_grime, sill_grime * 0.44)
    out = core.mix_rgb(pane, c_steel, frame * 0.94)
    out = core.mix_rgb(out, c_bolt, bolts * frame * 0.74)
    return core.to_rgb_u8(core.clamp(out, 0.12, 0.98))


def generate(out_dir: Path | str) -> Dict[str, Dict[str, float]]:
    """Generate and save all 6 seamless Independent station texture maps."""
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
