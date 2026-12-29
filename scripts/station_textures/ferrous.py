"""Ferrous Hegemony station procedural texture set — Monolithic Armored Star-Fortress.

Visual charter: docs/FactionExamples/02-ferrous-hegemony-station.png
  - Hull: massive overlapping bolted battleship armor slabs, deep chamfered plate
    seams, heavy recessed blast-furnace radiator louvers, countersunk hex bolts &
    double-row armor rivets, blast-scarring & matte gunmetal wear vs polished
    machined bevels, subtle brushed brass/crimson honor stripe accents.
  - Detail normal: heavy cast-steel pitting, raised armor rivet rows, knurled
    tread channels, machined weld seams.
  - Emissive: armored vertical blast-slit casemate ports, intense glowing
    blast-furnace louver grates, red/amber tactical lighting strips behind steel cages.
  - Glaze: thick reinforced armored viewport slats with dark blast-shutter framing.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict

import numpy as np

from . import core


def _hex_bolt_lattice(size: int, cols: int, rows: int, radius: float = 5.5) -> tuple[np.ndarray, np.ndarray]:
    """Periodic oversized countersunk hexagonal armor bolts at slab corners."""
    px = (np.arange(size, dtype=np.float32) + 0.5)[None, :]
    py = (np.arange(size, dtype=np.float32) + 0.5)[:, None]
    cw = float(size) / cols
    ch = float(size) / rows

    inset_x = min(22.0, cw * 0.14)
    inset_y = min(22.0, ch * 0.14)
    lx = np.mod(px, cw)
    ly = np.mod(py, ch)

    bolt_h = np.zeros((size, size), dtype=np.float32)
    bolt_mask = np.zeros((size, size), dtype=np.float32)

    for bx in (inset_x, cw - inset_x):
        for by in (inset_y, ch - inset_y):
            dx = lx - bx
            dy = ly - by
            ax = np.abs(dx)
            ay = np.abs(dy)
            hex_d = np.maximum(ax, 0.5 * ax + 0.8660254 * ay)
            circ_d = np.sqrt(dx * dx + dy * dy)
            pocket = 1.0 - core.smoothstep(radius * 1.15, radius * 1.55, circ_d)
            head = 1.0 - core.smoothstep(radius * 0.72, radius * 1.0, hex_d)
            center_dimple = 1.0 - core.smoothstep(radius * 0.25, radius * 0.42, circ_d)
            h_loc = -0.24 * pocket + 0.40 * head - 0.12 * center_dimple
            bolt_h = np.where(pocket > 0.05, bolt_h + h_loc, bolt_h)
            bolt_mask = np.maximum(bolt_mask, head)

    return bolt_h, core.clamp(bolt_mask, 0.0, 1.0)


def _make_hull(size: int = 1024):
    u, v = core.coords(size)

    # 1. Massive staggered battleship armor strakes with deep chamfered seams
    strakes = core.brick_layout(
        size, cols=3, rows=6, stagger=0.5, mortar_px=7, bevel_px=10, seed=201
    )
    cid = strakes["cell_id"]
    row_idx = (cid - 1) // 3
    slab_tone = core.panel_rand(cid, seed=203, lo=0.0, hi=1.0)
    slab_kind = core.panel_rand(cid, seed=204, lo=0.0, hi=1.0)

    # Stepped overlapping upper-strake rib line across non-louver slabs (cleanly aligned inside slabs!)
    fx, fy = strakes["fx"], strakes["fy"]
    sub_seam_v = (
        (1.0 - core.smoothstep(0.008, 0.016, np.abs(fx - 0.5)))
        * (slab_kind < 0.36).astype(np.float32)
        * (1.0 - strakes["seam"])
    )
    sub_edge_v = (
        (1.0 - core.smoothstep(0.014, 0.032, np.abs(fx - 0.5)))
        * (1.0 - sub_seam_v)
        * (slab_kind < 0.36).astype(np.float32)
    )

    seam = core.clamp(np.maximum(strakes["seam"], sub_seam_v * 0.85), 0.0, 1.0)
    edge = core.clamp(np.maximum(strakes["edge"], sub_edge_v * 0.72), 0.0, 1.0)
    height = strakes["height"] * (1.0 - sub_seam_v * 0.68)

    # 2. Heavy recessed blast-furnace radiator louver bays cleanly centered inside dedicated slabs
    # Keep row 3 clean for the ceremonial crimson/brass honor strake belt!
    in_louver = (
        core.smoothstep(0.18, 0.22, fx)
        * (1.0 - core.smoothstep(0.78, 0.82, fx))
        * core.smoothstep(0.24, 0.29, fy)
        * (1.0 - core.smoothstep(0.71, 0.76, fy))
    )
    louver_cowling = (
        core.smoothstep(0.14, 0.18, fx)
        * (1.0 - core.smoothstep(0.82, 0.86, fx))
        * core.smoothstep(0.19, 0.24, fy)
        * (1.0 - core.smoothstep(0.76, 0.81, fy))
    ) - in_louver
    louver_sel = ((slab_kind > 0.70) & (row_idx != 3)).astype(np.float32)
    louver_mask = in_louver * louver_sel
    cowling_mask = core.clamp(louver_cowling, 0.0, 1.0) * louver_sel
    height = core.clamp(height + cowling_mask * 0.09, 0.0, 1.0)
    height = core.add_louvers(height, louver_mask, pitch_px=9, depth=0.46, vertical=False)

    # 3. Oversized countersunk hex bolts + heavy armor rivet rows along seams
    bolt_h, bolt_mask = _hex_bolt_lattice(size, cols=3, rows=6, radius=5.4)
    rivets = core.rivet_grid(size, cols=3, rows=6, inset_px=15.0, spacing_px=24.0, radius=2.7, seed=205)
    rivets = rivets * (1.0 - louver_mask) * (1.0 - seam)
    height = core.clamp(height + bolt_h * (1.0 - louver_mask) + rivets * 0.18, 0.0, 1.0)

    # 4. Crisp shrapnel blast-scarring gouges (angular & sharp, never soft blotches!) + rolled steel grain
    u_w, v_w = core.warp_coords(size, freq=12, amp=0.025, octaves=2, seed=206)
    gouge_raw = core.ridged_fbm(size, base_freq=(18, 10), octaves=3, sharpness=4.5, seed=207)
    gouge_w = core.sample_periodic(gouge_raw, u_w, v_w)
    scar_region = core.smoothstep(0.66, 0.80, core.fbm(size, base_freq=7, octaves=3, seed=208))
    blast_gouges = core.smoothstep(0.62, 0.86, gouge_w) * scar_region * (1.0 - louver_mask) * (1.0 - seam)
    rolled_grain = core.directional_grain(size, freq_x=72, freq_y=10, octaves=3, seed=209)
    steel_mottle = core.fbm(size, base_freq=14, octaves=4, seed=210)
    height = core.clamp(
        height - blast_gouges * 0.16 + (rolled_grain - 0.5) * 0.048 + (steel_mottle - 0.5) * 0.036,
        0.0,
        1.0,
    )

    # 5. Ceremonial legion honor belt cleanly inlaid across strake row 3 (v in [0.50, 0.667])
    honor_band = (
        core.smoothstep(0.545, 0.551, v)
        * (1.0 - core.smoothstep(0.618, 0.624, v))
        * (1.0 - seam)
    )
    brass_piping = (
        (
            core.smoothstep(0.538, 0.543, v) * (1.0 - core.smoothstep(0.550, 0.555, v))
            + core.smoothstep(0.619, 0.624, v) * (1.0 - core.smoothstep(0.631, 0.636, v))
        )
        * (1.0 - seam)
    )
    wear_chip = core.smoothstep(0.62, 0.78, core.fbm(size, base_freq=22, octaves=3, seed=211))
    honor_band = honor_band * (1.0 - wear_chip * 0.45) * (1.0 - blast_gouges * 0.85)

    # Downward furnace soot & exhaust streaks
    soot_streaks = core.streaks(size, count=56, length_px=145, width_px=5.0, seed=212, downward=True)

    # --- Albedo (neutral-bright modulation mean ~0.79, floor >= 0.42) ---
    c_steel_lo = core.rgb(0.75, 0.78, 0.81)
    c_steel_hi = core.rgb(0.89, 0.91, 0.94)
    c_machined = core.rgb(0.96, 0.98, 1.00)
    c_seam_dk = core.rgb(0.43, 0.45, 0.48)
    c_scar_dk = core.rgb(0.52, 0.54, 0.57)
    c_crimson_honor = core.rgb(0.93, 0.64, 0.62)
    c_brass_trim = core.rgb(0.99, 0.90, 0.69)

    albedo = core.mix_rgb(c_steel_lo, c_steel_hi, slab_tone)
    albedo = albedo * (0.94 + 0.10 * rolled_grain[..., None] + 0.05 * (steel_mottle[..., None] - 0.5))
    albedo = core.mix_rgb(albedo, c_crimson_honor, honor_band * 0.58)
    albedo = core.mix_rgb(albedo, c_brass_trim, core.clamp(brass_piping, 0.0, 1.0) * 0.82)
    machined_mask = core.clamp(edge * 0.78 + cowling_mask * 0.68 + bolt_mask * 0.84 + rivets * 0.76, 0.0, 1.0)
    albedo = core.mix_rgb(albedo, c_machined, machined_mask * 0.70)
    louver_slat = core.louver_pattern(size, pitch_px=9, vertical=False)
    albedo = core.mix_rgb(albedo, c_seam_dk, louver_mask * (1.0 - louver_slat * 0.60) * 0.84)
    albedo = core.mix_rgb(albedo, c_scar_dk, blast_gouges * 0.68)
    albedo = core.mix_rgb(albedo, c_seam_dk, seam * 0.88)
    albedo = albedo * (1.0 - soot_streaks[..., None] * 0.15)
    albedo = core.clamp(albedo, 0.42, 0.99)

    # --- Normal & ORM ---
    hull_normal = core.height_to_normal(height, strength=6.8)
    ao = core.height_to_ao(height, radii=(4, 12, 28), strength=1.30, floor=0.38)
    ao = core.clamp(ao - seam * 0.18 - louver_mask * (1.0 - louver_slat) * 0.22 - blast_gouges * 0.14, 0.38, 1.0)

    roughness = (
        0.58
        + 0.12 * (1.0 - slab_tone)
        + 0.09 * (steel_mottle - 0.5)
        - 0.28 * edge
        - 0.24 * bolt_mask
        - 0.18 * rivets
        - 0.18 * core.clamp(brass_piping, 0.0, 1.0)
        + 0.20 * blast_gouges
        + 0.20 * seam
        + 0.16 * soot_streaks
    )
    metalness = (
        0.74
        + 0.10 * slab_tone
        + 0.16 * edge
        + 0.14 * bolt_mask
        + 0.14 * core.clamp(brass_piping, 0.0, 1.0)
        - 0.22 * honor_band
        - 0.45 * seam
        - 0.28 * soot_streaks
        - 0.18 * blast_gouges
    )
    hull_orm = core.pack_orm(ao, core.clamp(roughness, 0.20, 0.92), core.clamp(metalness, 0.14, 0.94))
    return core.to_rgb_u8(albedo), hull_normal, hull_orm


def _make_detail_normal(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # 1. Heavy cast-steel pitting & forged texture (punchy close-range relief)
    cast_pit = core.fbm(size, base_freq=28, octaves=4, seed=220)
    f1_pit, _, _ = core.worley(size, cells=28, jitter=0.92, seed=221)
    micro_pits = core.smoothstep(0.28, 0.06, f1_pit) * core.smoothstep(0.42, 0.72, cast_pit)
    rolled = core.directional_grain(size, freq_x=96, freq_y=14, octaves=3, seed=222)

    # 2. Machined weld-seam channels with rippled weld beads (centered away from border pixel 0)
    gx = np.abs(np.mod(u * 2.0, 1.0) - 0.5) * (size / 2.0)
    gy = np.abs(np.mod(v * 2.0, 1.0) - 0.5) * (size / 2.0)
    weld_band_x = 1.0 - core.smoothstep(1.8, 5.2, gx)
    weld_band_y = 1.0 - core.smoothstep(1.8, 5.2, gy)
    bead_x = (0.45 + 0.55 * np.sin(v * math.pi * 2.0 * 64.0)) * weld_band_x
    bead_y = (0.45 + 0.55 * np.sin(u * math.pi * 2.0 * 64.0)) * weld_band_y
    weld_h = np.maximum(bead_x, bead_y) * 0.28 - np.maximum(
        1.0 - core.smoothstep(0.5, 1.8, gx), 1.0 - core.smoothstep(0.5, 1.8, gy)
    ) * 0.18

    # 3. Raised heavy armor rivet rows running parallel to weld channels
    rivets = core.rivet_grid(size, cols=2, rows=2, inset_px=20.0, spacing_px=22.0, radius=3.5, seed=223)

    # 4. Crisp knurled anti-slip tread channels in alternating deck bands
    knurl_band = (
        core.smoothstep(0.14, 0.17, v) * (1.0 - core.smoothstep(0.36, 0.39, v))
        + core.smoothstep(0.61, 0.64, v) * (1.0 - core.smoothstep(0.83, 0.86, v))
    )
    knurl_d1 = np.abs(np.mod((u + v) * 32.0, 1.0) - 0.5) * 2.0
    knurl_d2 = np.abs(np.mod((u - v) * 32.0, 1.0) - 0.5) * 2.0
    knurl = (1.0 - np.maximum(knurl_d1, knurl_d2)) * knurl_band

    h = (
        0.52
        + (cast_pit - 0.5) * 0.18
        + (rolled - 0.5) * 0.10
        - micro_pits * 0.24
        + weld_h
        + rivets * 0.34
        + knurl * 0.24
    )
    return core.height_to_normal(core.clamp(h, 0.0, 1.0), strength=6.6)


def _make_emissive(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # 6 brutalist armored tiers alternating blast-slit casemates & blast-furnace louver grates
    rows = 6
    gy = v * rows
    row_i = np.floor(gy).astype(np.int32) % rows
    fy = (gy - np.floor(gy)).astype(np.float32)

    is_furnace_row = ((row_i % 2) == 1).astype(np.float32)

    # Armored vertical blast-slit casemate ports (14 bold embrasures per row)
    cols_slit = 14
    gx_s = u * cols_slit
    ix_s = np.floor(gx_s).astype(np.int32) % cols_slit
    fx_s = (gx_s - np.floor(gx_s)).astype(np.float32)
    slit_id = row_i * 31 + ix_s + 1
    slit_lit = (core.panel_rand(slit_id, seed=230) < 0.90).astype(np.float32)
    slit_tone = core.panel_rand(slit_id, seed=231, lo=0.78, hi=1.0)
    slit_open = (
        core.smoothstep(0.14, 0.19, fx_s)
        * (1.0 - core.smoothstep(0.81, 0.86, fx_s))
        * core.smoothstep(0.11, 0.17, fy)
        * (1.0 - core.smoothstep(0.79, 0.85, fy))
    )
    slit_bar = 1.0 - core.smoothstep(0.035, 0.072, np.abs(fx_s - 0.5))
    slit_pane = slit_open * (1.0 - slit_bar * 0.72) * core.lerp(0.22, slit_tone, slit_lit)

    # Wide blast-furnace louver grates (4 massive furnace bays per row)
    cols_f = 4
    gx_f = u * cols_f
    fx_f = (gx_f - np.floor(gx_f)).astype(np.float32)
    furn_open = (
        core.smoothstep(0.05, 0.09, fx_f)
        * (1.0 - core.smoothstep(0.91, 0.95, fx_f))
        * core.smoothstep(0.09, 0.15, fy)
        * (1.0 - core.smoothstep(0.81, 0.87, fy))
    )
    louver_bars = 1.0 - core.smoothstep(0.16, 0.26, np.abs(np.mod(fy * 5.0, 1.0) - 0.5) * 2.0)
    stanchions = 1.0 - core.smoothstep(0.03, 0.065, np.abs(np.mod(fx_f * 4.0, 1.0) - 0.5) * 2.0)
    cage = np.maximum(louver_bars * 0.78, stanchions * 0.88)
    furnace_fire = 0.82 + 0.22 * core.fbm(size, base_freq=(12, 16), octaves=3, seed=232)
    furn_pane = furn_open * (1.0 - cage * 0.82) * furnace_fire

    # Red/amber tactical walkway light strip below each armored deck ledge
    tac_strip = (
        core.smoothstep(0.87, 0.895, fy)
        * (1.0 - core.smoothstep(0.945, 0.97, fy))
        * core.smoothstep(0.10, 0.16, np.abs(np.mod(u * 12.0, 1.0) - 0.5) * 2.0)
    )

    lit_val = core.lerp(slit_pane, furn_pane, is_furnace_row)

    c_steel_dark = core.rgb(0.09, 0.10, 0.11)
    c_hot_core = core.rgb(1.00, 0.96, 0.80)
    c_furnace_amber = core.rgb(1.00, 0.80, 0.48)
    c_tac_red = core.rgb(1.00, 0.62, 0.40)

    glow_col = core.mix_rgb(c_furnace_amber, c_hot_core, core.smoothstep(0.35, 0.88, lit_val))
    out = core.mix_rgb(c_steel_dark, glow_col, core.clamp(lit_val * 1.18, 0.0, 1.0))
    out = core.mix_rgb(out, c_tac_red, tac_strip * 0.88)
    return core.to_rgb_u8(core.clamp(out, 0.07, 1.0))


def _make_glaze(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # Thick reinforced armored viewport slats with dark blast-shutter framing (5 cols x 4 rows)
    cols, rows = 5, 4
    gx = u * cols
    gy = v * rows
    ix = np.floor(gx).astype(np.int32) % cols
    iy = np.floor(gy).astype(np.int32) % rows
    fx = (gx - np.floor(gx)).astype(np.float32)
    fy = (gy - np.floor(gy)).astype(np.float32)

    # Bold chamfered armored viewport cutout (generous luminous glass area!)
    lx = np.abs(fx - 0.5)
    ly = np.abs(fy - 0.5)
    chamfer = lx * 0.82 + ly * 1.05
    opening = (
        (1.0 - core.smoothstep(0.40, 0.43, lx))
        * (1.0 - core.smoothstep(0.37, 0.40, ly))
        * (1.0 - core.smoothstep(0.64, 0.68, chamfer))
    )
    bevel_ring = (
        (1.0 - core.smoothstep(0.45, 0.48, lx))
        * (1.0 - core.smoothstep(0.42, 0.45, ly))
        * (1.0 - core.smoothstep(0.70, 0.74, chamfer))
    ) * (1.0 - opening)

    # Sleek armored horizontal blast-shutter reinforcement bars
    shutter_bar1 = 1.0 - core.smoothstep(0.025, 0.055, np.abs(fy - 0.36))
    shutter_bar2 = 1.0 - core.smoothstep(0.025, 0.055, np.abs(fy - 0.64))
    slats = np.maximum(shutter_bar1, shutter_bar2) * opening

    cid = iy * cols + ix + 1
    cell_var = core.panel_rand(cid, seed=240, lo=0.0, hi=1.0)
    refl = np.power(0.5 + 0.5 * np.sin((fx * 1.4 - fy * 1.2 + cell_var) * math.pi * 2.0), 2.5)
    interior_glow = np.exp(-((fx - 0.5) ** 2 * 3.8 + (fy - 0.52) ** 2 * 5.0)) * (0.48 + 0.48 * cell_var)

    rivets = core.rivet_grid(size, cols=cols, rows=rows, inset_px=5.0, spacing_px=26.0, radius=2.1, seed=241)

    c_frame = core.rgb(0.16, 0.19, 0.22)
    c_bevel = core.rgb(0.48, 0.53, 0.58)
    c_glass = core.rgb(0.58, 0.71, 0.82)
    c_glass_hi = core.rgb(0.90, 0.96, 1.00)
    c_bridge_warm = core.rgb(0.98, 0.82, 0.56)

    pane = core.mix_rgb(c_glass, c_bridge_warm, interior_glow * 0.55)
    pane = core.mix_rgb(pane, c_glass_hi, refl * 0.58)
    out = core.mix_rgb(c_frame, c_bevel, core.clamp(bevel_ring * 0.90 + rivets * 0.80, 0.0, 1.0))
    out = core.mix_rgb(out, pane, opening)
    out = core.mix_rgb(out, c_frame * 1.15, slats * 0.88)
    return core.to_rgb_u8(core.clamp(out, 0.12, 0.99))


def generate(out_dir: Path | str) -> Dict[str, Dict[str, float]]:
    """Generate and save all 6 seamless Ferrous Hegemony station texture maps."""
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
