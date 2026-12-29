"""Red Ledger station procedural texture set — Captured Asteroid Mining Fortress & Iron Vault.

Visual charter: docs/FactionExamples/04-red-ledger-station.png
  - Hull: dual-read forged-iron + fractured-basalt strata texture! Layered rough
    angular iron plates & riveted smelter bands overlaid with deep jagged
    fractured mineral crevices, heavy soot/slag grime, copper-oxide patina veins
    & rough industrial pitting (pairs with vertex-color rock-vs-metal shader).
  - Detail normal: jagged fractured basalt strata & micro-pitting blended with
    heavy hammered cast-iron grain, tally-score gouges & oversized hex bolts.
  - Emissive: glowing blast-smelter furnace grates, barred iron foundry vents,
    fiery amber-orange molten glow behind heavy horizontal iron louver bars.
  - Glaze: soot-streaked reinforced smelter skylight ribs with industrial
    wire-mesh blast glass.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict

import numpy as np

from . import core


def _tally_scratches(size: int, count: int = 18, seed: int = 408) -> np.ndarray:
    """Signature Red Ledger boarding prize-count vertical tally score groups."""
    gen = core.rng(seed)
    out = np.zeros((size, size), dtype=np.float32)
    x_grid = np.arange(size, dtype=np.float32)
    y_grid = np.arange(size, dtype=np.float32)

    for _ in range(count):
        cx = float(gen.random() * size)
        cy = float(gen.random() * size)
        n_marks = int(gen.integers(3, 6))
        h_len = float(22 + gen.random() * 24)
        spacing = float(6.5 + gen.random() * 2.5)

        dy = np.abs(y_grid - cy)
        dy = np.minimum(dy, size - dy)
        ys = np.where(dy < h_len * 0.65)[0]
        if len(ys) == 0:
            continue
        y_prof = 1.0 - core.smoothstep(h_len * 0.38, h_len * 0.56, dy[ys])

        for m in range(n_marks):
            mx = (cx + (m - n_marks * 0.5) * spacing) % size
            dx = np.abs(x_grid - mx)
            dx = np.minimum(dx, size - dx)
            xs = np.where(dx < 3.5)[0]
            if len(xs) == 0:
                continue
            x_prof = 1.0 - core.smoothstep(0.7, 2.2, dx[xs])
            out[np.ix_(ys, xs)] = np.maximum(out[np.ix_(ys, xs)], y_prof[:, None] * x_prof[None, :])

    return out


def _make_hull(size: int = 1024):
    u, v = core.coords(size)

    # 1. Geological jagged fractured basalt strata (strongly domain-warped — ZERO straight polygon webs!)
    u_w1, v_w1 = core.warp_coords(size, freq=5, amp=0.065, octaves=4, seed=401)
    u_w2, v_w2 = core.warp_coords(size, freq=10, amp=0.045, octaves=3, seed=402)
    # Diagonal stratified volcanic rock shelves + secondary craggy cross-strata
    strata_a = core.ridged_fbm(size, base_freq=(4, 7), octaves=5, persistence=0.55, sharpness=2.4, seed=403)
    strata_b = core.ridged_fbm(size, base_freq=(9, 13), octaves=4, persistence=0.55, sharpness=2.6, seed=404)
    strata = core.sample_periodic(strata_a, u_w1, v_w1) * 0.65 + core.sample_periodic(strata_b, u_w2, v_w2) * 0.35

    # Jagged tectonic fracture crevices: domain-warped Voronoi ridges broken up organically by fracture zones
    _, f21_rock, _ = core.worley(size, cells=7, jitter=0.95, seed=405)
    f21_warped = core.sample_periodic(f21_rock, u_w2, v_w2)
    fracture_zone = core.smoothstep(0.42, 0.72, core.fbm(size, base_freq=5, octaves=3, seed=406))
    rock_cracks = (1.0 - core.smoothstep(0.012, 0.068, f21_warped)) * fracture_zone
    # Sharp craggy basalt ledge fissures from ridged noise troughs
    strata_crevice = core.smoothstep(0.28, 0.08, strata) * 0.75
    fissures = core.clamp(np.maximum(rock_cracks, strata_crevice), 0.0, 1.0)
    rock_grain = core.fbm(size, base_freq=28, octaves=4, seed=407)
    basalt_h = core.clamp(0.55 + (strata - 0.5) * 0.42 - fissures * 0.30 + (rock_grain - 0.5) * 0.16, 0.0, 1.0)

    # 2. Brutalist forged-iron armor plates, vertical pilasters & riveted smelter bands
    plates = core.panel_layout(
        size, cols=4, rows=4, bevel_px=6, groove_px=5, sub_prob=0.56, max_depth=2, seed=415
    )
    pid = plates["panel_id"]
    p_tone = core.panel_rand(pid, seed=416, lo=0.0, hi=1.0)
    p_kind = core.panel_rand(pid, seed=417, lo=0.0, hi=1.0)

    # Bold horizontal riveted smelter strake bands across v=0.25 and v=0.75
    band_h = np.maximum(
        1.0 - core.smoothstep(0.030, 0.042, np.abs(v - 0.25)),
        1.0 - core.smoothstep(0.030, 0.042, np.abs(v - 0.75)),
    )
    band_edge = np.maximum(
        1.0 - core.smoothstep(0.004, 0.010, np.abs(np.abs(v - 0.25) - 0.036)),
        1.0 - core.smoothstep(0.004, 0.010, np.abs(np.abs(v - 0.75) - 0.036)),
    )
    # Brutalist vertical pilaster ribbing on ~35% of forged iron bays
    pilaster_rib = core.corrugation(size, freq=20, vertical=True, sharpness=2.2)
    pilaster_mask = (p_kind > 0.65).astype(np.float32) * plates["center_mask"] * (1.0 - band_h)

    # Heavy forged rivets along smelter bands & plate seams
    rivets = core.rivet_grid(size, cols=4, rows=4, inset_px=12.0, spacing_px=22.0, radius=2.9, seed=419)
    band_riv_u = np.abs(np.mod(u * 32.0, 1.0) - 0.5) * (size / 32.0)
    band_riv_v = np.minimum(np.abs(v - 0.25), np.abs(v - 0.75)) * size
    band_riv_d = np.sqrt(band_riv_u ** 2 + np.maximum(0.0, np.abs(band_riv_v - 15.0)) ** 2)
    band_rivets = np.sqrt(np.maximum(0.0, 1.0 - (band_riv_d / 3.5) ** 2)) * (1.0 - core.smoothstep(2.9, 3.9, band_riv_d))

    # Signature Red Ledger vertical boarding tally marks
    tallies = _tally_scratches(size, count=22, seed=408) * plates["center_mask"] * (1.0 - band_h)

    # Dual-read heightfield: strong architectural iron ribs + rugged basalt strata relief
    iron_h = plates["height"] * 0.76 + band_h * 0.16 + (pilaster_rib - 0.5) * 0.14 * pilaster_mask
    height = core.clamp(
        iron_h * 0.64
        + basalt_h * 0.36
        - rock_cracks * 0.18 * (1.0 - band_h * 0.75)
        + rivets * 0.16 * (1.0 - plates["seam"])
        + band_rivets * 0.18
        - tallies * 0.16,
        0.0,
        1.0,
    )

    # 3. Heavy soot/slag grime streaks + selective copper-oxide verdigris patina veins
    soot_streaks = core.streaks(size, count=76, length_px=165, width_px=5.5, seed=410, downward=True)
    slag_noise = core.fbm(size, base_freq=10, octaves=4, seed=411)
    patina_region = core.smoothstep(0.58, 0.76, core.fbm(size, base_freq=6, octaves=4, seed=412))
    patina_veins = core.clamp((fissures * 0.85 + plates["seam"] * 0.55) * patina_region, 0.0, 1.0)

    # --- Albedo (neutral-bright rugged modulation mean ~0.79, floor >= 0.42) ---
    c_iron_lo = core.rgb(0.75, 0.73, 0.73)
    c_iron_hi = core.rgb(0.90, 0.87, 0.85)
    c_strata_hi = core.rgb(0.94, 0.89, 0.84)
    c_band = core.rgb(0.89, 0.82, 0.76)
    c_rivet_hi = core.rgb(0.97, 0.94, 0.90)
    c_patina = core.rgb(0.68, 0.88, 0.82)
    c_tally_hi = core.rgb(0.97, 0.90, 0.84)
    c_crevice = core.rgb(0.43, 0.41, 0.40)

    albedo = core.mix_rgb(c_iron_lo, c_iron_hi, p_tone)
    albedo = core.mix_rgb(albedo, c_strata_hi, core.smoothstep(0.46, 0.84, strata) * 0.48)
    albedo = albedo * (0.93 + 0.12 * rock_grain[..., None] + 0.07 * (slag_noise[..., None] - 0.5))
    albedo = albedo * (1.0 + (pilaster_rib[..., None] - 0.5) * 0.12 * pilaster_mask[..., None])
    albedo = core.mix_rgb(albedo, c_band, band_h * 0.65)
    wear_hi = core.clamp(plates["edge"] * 0.70 + band_edge * 0.65 + rivets * 0.75 + band_rivets * 0.85, 0.0, 1.0)
    albedo = core.mix_rgb(albedo, c_rivet_hi, wear_hi * 0.65)
    albedo = core.mix_rgb(albedo, c_tally_hi, tallies * 0.62)
    albedo = core.mix_rgb(albedo, c_patina, patina_veins * 0.56)
    deep_crack = core.clamp(np.maximum(plates["seam"] * 0.88, fissures * 0.74), 0.0, 1.0)
    albedo = core.mix_rgb(albedo, c_crevice, deep_crack * 0.84)
    albedo = albedo * (1.0 - soot_streaks[..., None] * 0.18)
    albedo = core.clamp(albedo, 0.42, 0.99)

    # --- Normal & ORM ---
    hull_normal = core.height_to_normal(height, strength=6.8)
    ao = core.height_to_ao(height, radii=(4, 12, 28), strength=1.35, floor=0.38)
    ao = core.clamp(ao - deep_crack * 0.22 - tallies * 0.12, 0.38, 1.0)

    roughness = (
        0.66
        + 0.14 * (1.0 - strata)
        + 0.16 * fissures
        + 0.16 * soot_streaks
        + 0.12 * patina_veins
        - 0.30 * wear_hi
        - 0.16 * tallies
        + 0.12 * plates["seam"]
    )
    metalness = (
        0.54
        + 0.16 * band_h
        + 0.30 * wear_hi
        + 0.18 * tallies
        - 0.28 * fissures
        - 0.26 * soot_streaks
        - 0.32 * patina_veins
        - 0.30 * plates["seam"]
    )
    hull_orm = core.pack_orm(ao, core.clamp(roughness, 0.24, 0.94), core.clamp(metalness, 0.10, 0.90))
    return core.to_rgb_u8(albedo), hull_normal, hull_orm


def _make_detail_normal(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # 1. Domain-warped jagged fractured basalt strata & mineral micro-pitting (zero geometric grid!)
    u_w, v_w = core.warp_coords(size, freq=8, amp=0.055, octaves=3, seed=420)
    basalt_ridge = core.sample_periodic(
        core.ridged_fbm(size, base_freq=(10, 14), octaves=4, sharpness=2.4, seed=421), u_w, v_w
    )
    f1_pit, f21_b, _ = core.worley(size, cells=16, jitter=0.95, seed=422)
    f21_w = core.sample_periodic(f21_b, u_w, v_w)
    crack_mask = core.smoothstep(0.45, 0.72, core.fbm(size, base_freq=8, octaves=3, seed=423))
    jagged_cracks = (1.0 - core.smoothstep(0.015, 0.085, f21_w)) * crack_mask
    mineral_pits = core.smoothstep(0.26, 0.04, f1_pit) * 0.65

    # 2. Heavy hammered cast-iron peen dimples & gritty forged grain
    f1_peen, _, _ = core.worley(size, cells=34, jitter=0.88, seed=424)
    peen_dimples = core.smoothstep(0.55, 0.10, f1_peen)
    iron_grit = core.fbm(size, base_freq=32, octaves=3, seed=425)

    # 3. Oversized forged hex bolt bosses (4x4 periodic grid)
    step = size / 4.0
    px = (np.arange(size, dtype=np.float32) + 0.5)[None, :]
    py = (np.arange(size, dtype=np.float32) + 0.5)[:, None]
    dx = np.mod(px, step) - step * 0.5
    dy = np.mod(py, step) - step * 0.5
    hex_d = np.maximum(np.abs(dx), 0.5 * np.abs(dx) + 0.8660254 * np.abs(dy))
    bolt_boss = 1.0 - core.smoothstep(4.5, 6.6, hex_d)
    bolt_ring = core.smoothstep(6.2, 7.5, np.sqrt(dx * dx + dy * dy)) * (
        1.0 - core.smoothstep(8.0, 9.6, np.sqrt(dx * dx + dy * dy))
    )

    # 4. Rough tally gouges
    gouges = _tally_scratches(size, count=8, seed=426)

    h = (
        0.52
        + (basalt_ridge - 0.5) * 0.30
        - jagged_cracks * 0.24
        - mineral_pits * 0.14
        - peen_dimples * 0.11
        + (iron_grit - 0.5) * 0.10
        + bolt_boss * 0.32
        - bolt_ring * 0.12
        - gouges * 0.18
    )
    return core.height_to_normal(core.clamp(h, 0.0, 1.0), strength=6.0)


def _make_emissive(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # Brutalist barred iron smelter furnace grates & foundry vents (4 bays x 4 tiers, mean luma ~0.49)
    cols, rows = 4, 4
    gx = u * cols
    gy = v * rows
    ix = np.floor(gx).astype(np.int32) % cols
    iy = np.floor(gy).astype(np.int32) % rows
    fx = (gx - np.floor(gx)).astype(np.float32)
    fy = (gy - np.floor(gy)).astype(np.float32)

    cid = iy * cols + ix + 1
    bay_heat = core.panel_rand(cid, seed=430, lo=0.80, hi=1.0)
    bay_active = (core.panel_rand(cid, seed=431) < 0.92).astype(np.float32)

    # Generous furnace vent opening framed by heavy forged iron piers
    opening = (
        core.smoothstep(0.05, 0.09, fx)
        * (1.0 - core.smoothstep(0.91, 0.95, fx))
        * core.smoothstep(0.07, 0.11, fy)
        * (1.0 - core.smoothstep(0.89, 0.93, fy))
    )

    # Crisp horizontal iron louver bars + vertical foundry stanchions
    h_louvers = 1.0 - core.smoothstep(0.15, 0.25, np.abs(np.mod(fy * 5.0, 1.0) - 0.5) * 2.0)
    v_bars = 1.0 - core.smoothstep(0.055, 0.11, np.abs(np.mod(fx * 4.0, 1.0) - 0.5) * 2.0)
    grate = np.maximum(h_louvers * 0.84, v_bars * 0.86)

    # Churning molten furnace hearth behind the iron bars
    fire_turb = core.fbm(size, base_freq=(10, 14), octaves=4, seed=432)
    hearth_grad = 0.74 + 0.36 * core.smoothstep(0.12, 0.85, fy)
    core_heat = core.clamp(hearth_grad * (0.78 + 0.36 * fire_turb) * bay_heat, 0.0, 1.0)
    core_heat = core.lerp(0.24, core_heat, bay_active)

    c_iron_dk = core.rgb(0.08, 0.07, 0.07)
    c_ember = core.rgb(0.98, 0.50, 0.22)
    c_molten = core.rgb(1.00, 0.80, 0.42)
    c_whitehot = core.rgb(1.00, 0.96, 0.78)

    fire_col = core.mix_rgb(c_ember, c_molten, core.smoothstep(0.16, 0.58, core_heat))
    fire_col = core.mix_rgb(fire_col, c_whitehot, core.smoothstep(0.60, 0.92, core_heat))
    visible_fire = opening * (1.0 - grate * 0.84)
    out = core.mix_rgb(c_iron_dk, fire_col * (0.58 + 0.42 * core_heat[..., None]), visible_fire)
    return core.to_rgb_u8(core.clamp(out, 0.07, 1.0))


def _make_glaze(size: int = 512) -> np.ndarray:
    u, v = core.coords(size)

    # Soot-streaked reinforced smelter skylight ribs with industrial wire-mesh blast glass
    cols, rows = 4, 4
    fx = np.mod(u * cols, 1.0)
    fy = np.mod(v * rows, 1.0)

    rib_x = 1.0 - core.smoothstep(0.050, 0.080, np.minimum(fx, 1.0 - fx))
    rib_y = 1.0 - core.smoothstep(0.050, 0.080, np.minimum(fy, 1.0 - fy))
    mid_rib = 1.0 - core.smoothstep(0.022, 0.044, np.abs(fx - 0.5))
    frame = core.clamp(np.maximum.reduce([rib_x, rib_y, mid_rib * 0.80]), 0.0, 1.0)

    w1 = 1.0 - core.smoothstep(0.045, 0.11, np.abs(np.mod((u + v) * 32.0, 1.0) - 0.5) * 2.0)
    w2 = 1.0 - core.smoothstep(0.045, 0.11, np.abs(np.mod((u - v) * 32.0, 1.0) - 0.5) * 2.0)
    wire_mesh = np.maximum(w1, w2)

    soot = core.streaks(size, count=46, length_px=125, width_px=6.0, seed=440, downward=True)
    smoky_fbm = core.fbm(size, base_freq=10, octaves=4, seed=441)
    edge_soot = core.clamp(
        (1.0 - core.smoothstep(0.06, 0.21, np.minimum(fx, 1.0 - fx)))
        + (1.0 - core.smoothstep(0.06, 0.21, np.minimum(fy, 1.0 - fy))),
        0.0,
        1.0,
    )
    refl = np.power(0.5 + 0.5 * np.sin((u * 2.0 + v * 1.5) * math.pi * 2.0), 3.0)

    c_glass_base = core.rgb(0.72, 0.62, 0.48)
    c_glass_warm = core.rgb(0.97, 0.83, 0.60)
    c_wire = core.rgb(0.26, 0.24, 0.22)
    c_soot = core.rgb(0.26, 0.23, 0.20)
    c_iron = core.rgb(0.14, 0.13, 0.13)

    pane = core.mix_rgb(c_glass_base, c_glass_warm, core.clamp(0.36 + 0.38 * smoky_fbm + 0.35 * refl, 0.0, 1.0))
    pane = core.mix_rgb(pane, c_wire, wire_mesh * 0.55)
    pane = core.mix_rgb(pane, c_soot, core.clamp(soot * 0.52 + edge_soot * 0.38, 0.0, 0.68))
    out = core.mix_rgb(pane, c_iron, frame * 0.94)
    return core.to_rgb_u8(core.clamp(out, 0.11, 0.98))


def generate(out_dir: Path | str) -> Dict[str, Dict[str, float]]:
    """Generate and save all 6 seamless Red Ledger station texture maps."""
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
