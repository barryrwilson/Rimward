"""Lamplighter Guild station procedural texture set — Open-Well Gate-Service Drydock.

Visual charter: docs/FactionExamples/10-lamplighter-guild-station.png
  - Hull: heavy soot-blackened industrial drydock steel plates, crisp weathered
    yellow/black industrial caution-chevron bands along panel edges, recessed
    service hatches, heavy transverse girder ribs, oil/grease roughness puddles
    & diamond-plate deck patches.
  - Detail normal: crisp industrial diamond-plate anti-slip tread, heavy rivets,
    weld burn scars, brushed oily steel.
  - Emissive: heavy industrial drydock floodlight cages, glowing warm-amber
    workbay grilles & cobalt-blue diagnostic readout bays with protective steel bars.
  - Glaze: ribbed industrial Fresnel-lens skylight panels & heavy steel crane-booth
    window framing.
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

    # 1. Heavy industrial drydock steel cladding plates
    plates = core.panel_layout(
        size, cols=4, rows=4, bevel_px=6, groove_px=5, sub_prob=0.54, max_depth=2, seed=501
    )
    pid = plates["panel_id"]
    p_tone = core.panel_rand(pid, seed=502, lo=0.0, hi=1.0)
    p_kind = core.panel_rand(pid, seed=503, lo=0.0, hi=1.0)

    height = plates["height"] * 0.82

    # 2. Heavy transverse I-beam girder ribs (2 horizontal + 1 vertical structural web girder)
    girder_h = np.maximum(
        1.0 - core.smoothstep(0.018, 0.028, np.abs(v - 0.50)),
        1.0 - core.smoothstep(0.016, 0.025, np.minimum(v, 1.0 - v)),
    )
    girder_v = 1.0 - core.smoothstep(0.014, 0.022, np.abs(u - 0.50))
    girder = core.clamp(np.maximum(girder_h, girder_v * 0.85), 0.0, 1.0)
    girder_flange = girder * (
        core.smoothstep(0.008, 0.014, np.abs(v - 0.50))
        * core.smoothstep(0.007, 0.013, np.minimum(v, 1.0 - v))
    )
    height = core.clamp(height + girder * 0.11 + girder_flange * 0.07, 0.0, 1.0)

    # 3. Caution-chevron band regions bordering central transverse girder (tracked cleanly!)
    chev_band_region = core.clamp(
        (core.smoothstep(0.432, 0.438, v) * (1.0 - core.smoothstep(0.476, 0.482, v)))
        + (core.smoothstep(0.518, 0.524, v) * (1.0 - core.smoothstep(0.562, 0.568, v))),
        0.0,
        1.0,
    ) * (1.0 - plates["seam"]) * (1.0 - girder)
    chev_stripes = core.clamp(
        core.chevron_band(size, 0.432, 0.482, stripes=14, slant=1.0)
        + core.chevron_band(size, 0.518, 0.568, stripes=14, slant=-1.0),
        0.0,
        1.0,
    ) * (1.0 - plates["seam"]) * (1.0 - girder)
    chev_guard = core.smoothstep(0.415, 0.425, v) * (1.0 - core.smoothstep(0.575, 0.585, v))

    # 4. Recessed service hatches (prevent feature collisions with louvers & chevron bands!)
    hatches = core.add_bolted_hatches(size, pid, count=6, seed=504)
    has_hatch_panel = _panel_mask_from_overlap(pid, hatches["mask"])
    has_chev_panel = _panel_mask_from_overlap(pid, chev_guard)
    hatch_ok = (1.0 - has_chev_panel)
    hatch_mask = hatches["mask"] * hatch_ok
    hatch_seam = hatches["seam"] * hatch_ok
    hatch_bolts = hatches["bolts"] * hatch_ok
    height = core.lerp(height, height * 0.84 + hatches["height"] * 0.17, hatch_mask * 0.82)
    height = core.clamp(height - hatch_seam * 0.22 + hatch_bolts * 0.18, 0.0, 1.0)

    # Cooling louver bays ONLY on clean panels without hatches or chevrons
    fx, fy = plates["fx"], plates["fy"]
    louver_box = (
        core.smoothstep(0.18, 0.22, fx)
        * (1.0 - core.smoothstep(0.78, 0.82, fx))
        * core.smoothstep(0.24, 0.28, fy)
        * (1.0 - core.smoothstep(0.72, 0.76, fy))
    )
    louver_mask = (
        louver_box
        * (p_kind > 0.80).astype(np.float32)
        * plates["center_mask"]
        * (1.0 - girder)
        * (1.0 - has_hatch_panel)
        * (1.0 - has_chev_panel)
    )
    height = core.add_louvers(height, louver_mask, pitch_px=8, depth=0.40, vertical=False)

    # Diamond-plate anti-slip deck patches on designated walkway panels
    dplate = core.diamond_plate(size, freq=56)
    dplate_mask = (
        ((p_kind > 0.54) & (p_kind <= 0.80)).astype(np.float32)
        * plates["center_mask"]
        * (1.0 - girder)
        * (1.0 - has_hatch_panel)
        * (1.0 - chev_guard)
    )
    height = core.clamp(height + dplate * 0.085 * dplate_mask, 0.0, 1.0)

    # Heavy rivets marching along girder flanges & panel perimeters
    rivets = core.rivet_grid(size, cols=4, rows=4, inset_px=13.0, spacing_px=24.0, radius=2.6, seed=505)
    rivets = rivets * (1.0 - louver_mask) * (1.0 - plates["seam"])
    height = core.clamp(height + rivets * 0.16, 0.0, 1.0)

    # 5. Oil/grease puddles (smooth specular slicks!) + brushed oily steel + soot streaks
    scuff = core.fbm(size, base_freq=18, octaves=4, seed=506)
    chev_intact = 1.0 - core.smoothstep(0.62, 0.80, scuff) * 0.60
    oil_field = core.fbm(size, base_freq=7, octaves=4, seed=507)
    oil_puddles = core.smoothstep(0.62, 0.78, oil_field) * (1.0 - plates["seam"])
    soot_streaks = core.streaks(size, count=68, length_px=155, width_px=5.0, seed=508, downward=True)
    steel_brush = core.directional_grain(size, freq_x=72, freq_y=12, octaves=3, seed=509)
    height = core.clamp(height + (steel_brush - 0.5) * 0.042, 0.0, 1.0)

    # --- Albedo (neutral-bright industrial soot-steel modulation mean ~0.80, floor >= 0.42) ---
    c_steel_lo = core.rgb(0.77, 0.77, 0.76)
    c_steel_hi = core.rgb(0.90, 0.89, 0.86)
    c_girder = core.rgb(0.83, 0.82, 0.80)
    c_worn_edge = core.rgb(0.97, 0.96, 0.93)
    c_chev_yellow = core.rgb(0.99, 0.88, 0.44)
    c_chev_black = core.rgb(0.45, 0.44, 0.42)
    c_oil = core.rgb(0.64, 0.63, 0.60)
    c_seam = core.rgb(0.43, 0.43, 0.42)

    albedo = core.mix_rgb(c_steel_lo, c_steel_hi, p_tone)
    albedo = albedo * (0.94 + 0.10 * steel_brush[..., None] + 0.05 * (scuff[..., None] - 0.5))
    albedo = core.mix_rgb(albedo, c_worn_edge, dplate * dplate_mask * 0.38)
    chev_col = core.mix_rgb(c_chev_black, c_chev_yellow, chev_stripes)
    albedo = core.mix_rgb(albedo, chev_col, chev_band_region * chev_intact * 0.88)
    albedo = core.mix_rgb(albedo, c_girder, girder * 0.72)
    edge_hi = core.clamp(plates["edge"] * 0.68 + girder_flange * 0.68 + rivets * 0.78 + hatch_bolts * 0.78, 0.0, 1.0)
    albedo = core.mix_rgb(albedo, c_worn_edge, edge_hi * 0.62)
    albedo = core.mix_rgb(albedo, c_oil, oil_puddles * 0.38)
    louver_slat = core.louver_pattern(size, pitch_px=8, vertical=False)
    albedo = core.mix_rgb(albedo, c_seam, louver_mask * (1.0 - louver_slat * 0.58) * 0.84)
    albedo = albedo * (1.0 - soot_streaks[..., None] * 0.15)
    albedo = core.mix_rgb(albedo, c_seam, core.clamp(plates["seam"] * 0.88 + hatch_seam * 0.78, 0.0, 1.0))
    albedo = core.clamp(albedo, 0.42, 0.99)

    # --- Normal & ORM ---
    hull_normal = core.height_to_normal(height, strength=6.6)
    ao = core.height_to_ao(height, radii=(3, 10, 26), strength=1.26, floor=0.38)
    ao = core.clamp(ao - plates["seam"] * 0.18 - louver_mask * (1.0 - louver_slat) * 0.20, 0.38, 1.0)

    roughness = (
        0.64
        + 0.10 * (1.0 - p_tone)
        + 0.16 * soot_streaks
        + 0.14 * plates["seam"]
        - 0.40 * oil_puddles
        - 0.26 * edge_hi
        - 0.16 * dplate * dplate_mask
    )
    metalness = (
        0.68
        + 0.10 * p_tone
        + 0.18 * edge_hi
        + 0.14 * dplate * dplate_mask
        - 0.42 * chev_band_region * chev_intact
        - 0.26 * oil_puddles
        - 0.28 * soot_streaks
        - 0.40 * plates["seam"]
    )
    hull_orm = core.pack_orm(ao, core.clamp(roughness, 0.18, 0.92), core.clamp(metalness, 0.12, 0.92))
    return core.to_rgb_u8(albedo), hull_normal, hull_orm


def _make_detail_normal(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # 1. Crisp industrial diamond-plate anti-slip tread
    dplate = core.diamond_plate(size, freq=28)
    tread_zone = (
        (core.smoothstep(0.06, 0.10, v) * (1.0 - core.smoothstep(0.42, 0.46, v)))
        + (core.smoothstep(0.54, 0.58, v) * (1.0 - core.smoothstep(0.90, 0.94, v)))
    )

    # 2. Brushed oily rolled-steel grain + weld burn scars centered cleanly inside cells
    oily_brush = core.directional_grain(size, freq_x=96, freq_y=12, octaves=3, seed=520)
    burn_noise = core.fbm(size, base_freq=22, octaves=3, seed=521)
    gy = np.abs(np.mod(v * 2.0, 1.0) - 0.5) * (size / 2.0)
    gx = np.abs(np.mod(u * 2.0, 1.0) - 0.5) * (size / 2.0)
    weld_ch = np.maximum(1.0 - core.smoothstep(1.6, 5.2, gy), 1.0 - core.smoothstep(1.6, 5.2, gx))
    weld_bead = weld_ch * (0.50 + 0.50 * np.sin((u + v) * math.pi * 2.0 * 48.0)) * (0.75 + 0.45 * burn_noise)

    # 3. Heavy structural rivets bordering the tread plates
    rivets = core.rivet_grid(size, cols=2, rows=2, inset_px=18.0, spacing_px=20.0, radius=3.3, seed=522)

    h = (
        0.50
        + dplate * 0.30 * tread_zone
        + (oily_brush - 0.5) * 0.11
        + (burn_noise - 0.5) * 0.06
        + weld_bead * 0.24
        + rivets * 0.30
    )
    return core.height_to_normal(core.clamp(h, 0.0, 1.0), strength=5.8)


def _make_emissive(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # Heavy industrial drydock floodlight cages, workbay grilles & diagnostic readout bays (8 x 6, mean luma ~0.51)
    cols, rows = 8, 6
    gx = u * cols
    gy = v * rows
    ix = np.floor(gx).astype(np.int32) % cols
    iy = np.floor(gy).astype(np.int32) % rows
    fx = (gx - np.floor(gx)).astype(np.float32)
    fy = (gy - np.floor(gy)).astype(np.float32)

    cid = iy * cols + ix + 1
    lit = (core.panel_rand(cid, seed=530) < 0.92).astype(np.float32)
    tone = core.panel_rand(cid, seed=531, lo=0.80, hi=1.0)
    row_type = iy % 3

    # Generous illuminated industrial bay openings framed by crisp steel cages
    opening = (
        core.smoothstep(0.05, 0.09, fx)
        * (1.0 - core.smoothstep(0.91, 0.95, fx))
        * core.smoothstep(0.07, 0.11, fy)
        * (1.0 - core.smoothstep(0.89, 0.93, fy))
    )

    # Type 0: Bright drydock floodlight reflector dishes behind crisp protective steel wire cages
    d_lamp = np.sqrt((fx - 0.5) ** 2 * 2.6 + (fy - 0.5) ** 2 * 3.2)
    lamp_hot = 0.78 + 0.34 * np.exp(-d_lamp * d_lamp * 2.0)
    cage_x = 1.0 - core.smoothstep(0.04, 0.09, np.abs(np.mod(fx * 4.0, 1.0) - 0.5) * 2.0)
    cage_y = 1.0 - core.smoothstep(0.04, 0.09, np.abs(np.mod(fy * 3.0, 1.0) - 0.5) * 2.0)
    cage0 = np.maximum(cage_x, cage_y) * 0.80

    # Type 1: Glowing warm-amber louvered industrial workbay grille
    louver_y = 1.0 - core.smoothstep(0.14, 0.23, np.abs(np.mod(fy * 5.0, 1.0) - 0.5) * 2.0)
    louver_stanchion = 1.0 - core.smoothstep(0.03, 0.065, np.abs(fx - 0.5))
    cage1 = np.maximum(louver_y * 0.72, louver_stanchion * 0.86)
    work_glow = 0.88 + 0.18 * (1.0 - fy)

    # Type 2: Bright cobalt/ice-white diagnostic readout bay (crisp glowing telemetry bar-graph)
    bar_col = np.floor(fx * 6.0).astype(np.int32)
    bar_lvl = core.panel_rand(cid * 17 + bar_col, seed=532, lo=0.18, hi=0.68)
    in_bar = core.smoothstep(-0.05, 0.05, (1.0 - fy) - bar_lvl)
    bar_gap = 1.0 - core.smoothstep(0.05, 0.11, np.abs(np.mod(fx * 6.0, 1.0) - 0.5) * 2.0)
    scan_line = 0.90 + 0.10 * np.sin(fy * math.pi * 16.0)
    diag_glow = (0.58 + 0.44 * in_bar * (1.0 - bar_gap * 0.55)) * scan_line
    cage2 = (1.0 - core.smoothstep(0.025, 0.055, np.abs(fy - 0.5))) * 0.62

    bay_lum = np.where(row_type == 0, lamp_hot, np.where(row_type == 1, work_glow, diag_glow))
    bay_cage = np.where(row_type == 0, cage0, np.where(row_type == 1, cage1, cage2))

    c_steel_dk = core.rgb(0.09, 0.10, 0.11)
    c_warm_lamp = core.rgb(1.00, 0.95, 0.80)
    c_amber_work = core.rgb(1.00, 0.88, 0.66)
    c_diag_ice = core.rgb(0.88, 0.96, 1.00)

    col_bay = np.where(
        (row_type == 0)[..., None],
        c_warm_lamp,
        np.where((row_type == 1)[..., None], c_amber_work, c_diag_ice),
    )

    pane_val = core.clamp(bay_lum * core.lerp(0.22, tone, lit), 0.14, 1.0)
    visible = opening * (1.0 - bay_cage * 0.80)
    out = core.mix_rgb(c_steel_dk, col_bay * pane_val[..., None], visible)
    return core.to_rgb_u8(core.clamp(out, 0.07, 1.0))


def _make_glaze(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # Ribbed industrial Fresnel-lens skylight panels & heavy steel crane-booth framing (4 x 4)
    cols, rows = 4, 4
    gx = u * cols
    gy = v * rows
    ix = np.floor(gx).astype(np.int32) % cols
    iy = np.floor(gy).astype(np.int32) % rows
    fx = (gx - np.floor(gx)).astype(np.float32)
    fy = (gy - np.floor(gy)).astype(np.float32)

    is_fresnel = ((ix + iy) % 2 == 0).astype(np.float32)

    frame_x = 1.0 - core.smoothstep(0.052, 0.080, np.minimum(fx, 1.0 - fx))
    frame_y = 1.0 - core.smoothstep(0.052, 0.080, np.minimum(fy, 1.0 - fy))
    frame = core.clamp(np.maximum(frame_x, frame_y), 0.0, 1.0)
    rivets = core.rivet_grid(size, cols=cols, rows=rows, inset_px=5.0, spacing_px=24.0, radius=1.9, seed=540)

    rad = np.sqrt((fx - 0.5) ** 2 + (fy - 0.5) ** 2) * 2.0
    fresnel_step = np.mod(rad * 6.0, 1.0)
    fresnel_prism = core.smoothstep(0.05, 0.25, fresnel_step) * (1.0 - 0.55 * core.smoothstep(0.30, 0.95, fresnel_step))
    fresnel_hub = np.exp(-rad * rad * 6.5) * 0.35

    flutes = 0.55 + 0.45 * np.sin(fx * math.pi * 2.0 * 10.0)
    cross_mul = 1.0 - core.smoothstep(0.022, 0.044, np.abs(fy - 0.5))
    refl = np.power(0.5 + 0.5 * np.sin((u * 2.0 - v * 1.5) * math.pi * 2.0), 3.0)

    c_glass_lo = core.rgb(0.48, 0.64, 0.84)
    c_glass_hi = core.rgb(0.88, 0.95, 1.00)
    c_warm_bounce = core.rgb(0.96, 0.88, 0.68)
    c_steel = core.rgb(0.15, 0.16, 0.18)
    c_rivet = core.rgb(0.46, 0.48, 0.51)

    fresnel_col = core.mix_rgb(c_glass_lo, c_glass_hi, core.clamp(0.28 + 0.55 * fresnel_prism + fresnel_hub, 0.0, 1.0))
    fresnel_col = core.mix_rgb(fresnel_col, c_warm_bounce, fresnel_hub * 0.75)

    booth_col = core.mix_rgb(c_glass_lo * 0.95, c_glass_hi, core.clamp(0.26 + 0.35 * flutes + 0.40 * refl, 0.0, 1.0))
    booth_col = core.mix_rgb(booth_col, c_steel * 1.15, cross_mul * 0.85)

    pane = core.mix_rgb(booth_col, fresnel_col, is_fresnel)
    out = core.mix_rgb(pane, c_steel, frame * 0.95)
    out = core.mix_rgb(out, c_rivet, rivets * frame * 0.75)
    return core.to_rgb_u8(core.clamp(out, 0.12, 0.99))


def generate(out_dir: Path | str) -> Dict[str, Dict[str, float]]:
    """Generate and save all 6 seamless Lamplighter Guild station texture maps."""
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
