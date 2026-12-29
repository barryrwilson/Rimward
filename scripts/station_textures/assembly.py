"""The Assembly — Asymmetric Recursive Fractal Probe-Hive textures.

Visual charter: docs/FactionExamples/08-assembly-station.png
- hull: Ancient weathered ceramic-alloy probe hull scored with deep recursive
  multi-scale hexagonal honeycomb cells (nested hex-inside-hex!), etched
  micro-circuit telemetry traces, calibration crosshairs, subtle faded-orange
  copy-error corrosion blotches & dusty ceramic matte vs exposed metallic
  micro-contacts.
- detail_normal: Crisp micro-hex sub-lattice, etched diagnostic bus traces,
  tiny probe sensor sockets & brushed ceramic grain.
- emissive: Precision glowing teal optical aperture rings, fractal hex-cell
  telemetry data matrices, crisp horizontal diagnostic bars & occasional
  warm-amber copy-error cells.
- glaze: Hex-tiled optical collector glass array with concentric aperture lens
  rings & crisp dark structural hex struts.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict

import numpy as np

from . import core


def _make_hull() -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    size = 1024
    u, v = core.coords(size)

    # 1. Recursive Multi-Scale Hexagonal Honeycomb (Macro 5x6 + Nested Sub-Hex 15x18!)
    # Aspect ratio 6/5 = 1.20 (~ 2/sqrt(3) = 1.155) -> crisp near-regular hexagons,
    # and 15x18 is an EXACT 3x integer subdivision with 100% seamless wrap!
    macro = core.hex_layout(size, cols=5, rows=6, bevel_px=7, groove_px=5, seed=801)
    sub = core.hex_layout(size, cols=15, rows=18, bevel_px=3, groove_px=2, seed=809)

    m_dist = macro["dist"]
    m_id = macro["cell_id"]
    m_fx = macro["fx"] * 2.0 - 1.0  # [-1, 1] inside macro hex
    m_fy = macro["fy"] * 2.0 - 1.0

    # Deterministic per-macro-cell archetype:
    # ~40% showcase nested sub-hex honeycomb pockets, ~35% concentric recessed hex-inside-hex
    # sensor wells, ~25% solid calibrated ceramic plates with crosshairs & telemetry traces
    cell_arch = core.panel_rand(m_id, seed=811, lo=0.0, hi=1.0)
    is_subhex_cell = (cell_arch < 0.42).astype(np.float32)
    is_nested_well = ((cell_arch >= 0.42) & (cell_arch < 0.78)).astype(np.float32)
    is_copy_error = (core.panel_rand(m_id, seed=821, lo=0.0, hi=1.0) < 0.22).astype(np.float32)

    # Nested hex-inside-hex stepped well (using exact macro hex distance)
    inner_hex_frame = core.smoothstep(0.64, 0.70, m_dist) * (1.0 - core.smoothstep(0.76, 0.82, m_dist))
    inner_hex_recess = 1.0 - core.smoothstep(0.60, 0.66, m_dist)
    core_hex_boss = 1.0 - core.smoothstep(0.32, 0.37, m_dist)
    core_hex_groove = core.smoothstep(0.35, 0.39, m_dist) * (1.0 - core.smoothstep(0.41, 0.45, m_dist))

    # Sub-hex pocket carved cleanly inside macro hex interior (dist < 0.74)
    sub_zone = (1.0 - core.smoothstep(0.70, 0.78, m_dist)) * is_subhex_cell

    # 2. Calibration crosshairs & circular alignment reticles inside macro hex centers
    r_local = np.sqrt(m_fx * m_fx + m_fy * m_fy)
    cal_ring = (1.0 - core.smoothstep(0.015, 0.032, np.abs(r_local - 0.48))) * (1.0 - sub_zone)
    cross_x = (1.0 - core.smoothstep(0.012, 0.026, np.abs(m_fy))) * (1.0 - core.smoothstep(0.54, 0.60, np.abs(m_fx)))
    cross_y = (1.0 - core.smoothstep(0.012, 0.026, np.abs(m_fx))) * (1.0 - core.smoothstep(0.54, 0.60, np.abs(m_fy)))
    crosshair = np.maximum(cross_x, cross_y) * (1.0 - core.smoothstep(0.14, 0.20, r_local) * 0.0)
    # Break crosshair right at center for precision reticle look
    crosshair = crosshair * core.smoothstep(0.07, 0.11, r_local) * (1.0 - sub_zone * 0.8)

    # 3. Etched micro-circuit telemetry traces & exposed metallic via contacts (100% periodic)
    # Orthogonal + 60-deg trace bus channels on a clean 30-unit periodic grid
    tr_u = np.abs(np.mod(u * 30.0, 1.0) - 0.5) * 2.0
    tr_v = np.abs(np.mod(v * 36.0, 1.0) - 0.5) * 2.0
    tr_gate = core.fbm(size, base_freq=10, octaves=3, seed=827)
    bus_mask = core.smoothstep(0.52, 0.60, tr_gate) * (1.0 - macro["seam"])
    trace_h = (1.0 - core.smoothstep(0.06, 0.14, tr_v)) * bus_mask
    trace_v = (1.0 - core.smoothstep(0.06, 0.14, tr_u)) * (1.0 - core.smoothstep(0.40, 0.48, tr_gate)) * (1.0 - macro["seam"])
    traces = core.clamp(np.maximum(trace_h, trace_v), 0.0, 1.0) * (1.0 - sub_zone * 0.65)

    # Tiny circular metallic micro-contact pads along sub-hex centers & intersections
    s_fx = sub["fx"] * 2.0 - 1.0
    s_fy = sub["fy"] * 2.0 - 1.0
    s_r = np.sqrt(s_fx * s_fx + s_fy * s_fy)
    micro_contacts = (1.0 - core.smoothstep(0.14, 0.22, s_r)) * (sub_zone + (1.0 - sub_zone) * 0.35 * bus_mask)

    # 4. Ancient weathered ceramic grain + dusty grime + faded-orange copy-error blotches
    ceramic_noise = core.fbm(size, base_freq=10, octaves=5, persistence=0.56, seed=839)
    dust_speck = core.fbm(size, base_freq=32, octaves=4, persistence=0.60, seed=853)
    corr_blob = core.fbm(size, base_freq=8, octaves=4, seed=857)
    copy_err_mask = core.clamp(
        is_copy_error * core.smoothstep(0.32, 0.66, corr_blob) * (1.0 - macro["seam"])
        + core.smoothstep(0.72, 0.88, corr_blob) * 0.45,
        0.0,
        1.0,
    )
    grime_streaks = core.streaks(size, count=48, length_px=130, width_px=5.5, seed=863, downward=True)

    # Assemble crisp multi-scale fractal heightmap
    h = macro["height"] * 0.82
    # Carve sub-hex honeycomb pockets cleanly into selected macro cells
    sub_pocket_h = 0.42 + sub["height"] * 0.34
    h = core.lerp(h, sub_pocket_h, sub_zone)
    # Carve concentric nested hex-inside-hex wells into sensor cells
    h -= inner_hex_recess * is_nested_well * 0.16
    h += core_hex_boss * is_nested_well * 0.14
    h += inner_hex_frame * is_nested_well * 0.06
    h -= core_hex_groove * is_nested_well * 0.12
    # Etch telemetry traces, crosshairs & calibration rings cleanly
    h -= traces * 0.065
    h -= (crosshair + cal_ring) * 0.055
    h += micro_contacts * 0.07
    # Ancient weathered ceramic texture
    h += (ceramic_noise - 0.5) * 0.045 + (dust_speck - 0.5) * 0.025
    h = core.clamp(h, 0.0, 1.0)

    hull_normal = core.height_to_normal(h, strength=4.3)
    ao = core.height_to_ao(h, radii=(3, 9, 20), strength=1.18, floor=0.38)
    total_seam = core.clamp(np.maximum(macro["seam"], sub["seam"] * sub_zone * 0.85), 0.0, 1.0)
    ao = core.clamp(ao * (1.0 - total_seam * 0.32), 0.38, 1.0)

    # Neutral-bright weathered ceramic-alloy albedo (mean ~0.81, floor >= 0.44)
    c_ceram_hi = core.rgb(0.94, 0.93, 0.89)
    c_ceram_lo = core.rgb(0.82, 0.81, 0.78)
    c_sub_tint = core.rgb(0.80, 0.83, 0.84)
    c_orange_err = core.rgb(0.96, 0.78, 0.58)  # Subtle faded-orange copy-error blotch
    c_contact = core.rgb(0.95, 0.97, 0.98)
    c_seam = core.rgb(0.45, 0.46, 0.48)

    cell_tone = core.panel_rand(m_id, seed=877, lo=0.94, hi=1.05)[..., None]
    sub_tone = core.panel_rand(sub["cell_id"], seed=881, lo=0.92, hi=1.06)[..., None]

    albedo = core.mix_rgb(c_ceram_lo, c_ceram_hi, ceramic_noise) * cell_tone
    albedo = core.mix_rgb(albedo, c_sub_tint * sub_tone, sub_zone * 0.52)
    albedo = core.mix_rgb(albedo, c_orange_err, copy_err_mask * 0.62)
    # Darken etched telemetry traces & calibration reticles subtly, brighten contacts
    albedo = albedo * (1.0 - traces[..., None] * 0.10 - (crosshair + cal_ring)[..., None] * 0.12)
    albedo = core.mix_rgb(albedo, c_contact, micro_contacts * 0.78)
    # Dust/oil grime weathering streaks
    albedo = albedo * (1.0 - grime_streaks[..., None] * 0.12)
    albedo = core.mix_rgb(albedo, c_seam, total_seam * 0.78)
    albedo = albedo * (0.80 + 0.20 * ao[..., None])
    albedo = core.clamp(albedo, 0.44, 0.98)

    # ORM: dusty matte weathered ceramic (0.60..0.84) vs exposed metallic contacts/bevels/traces
    metal_expo = core.clamp(
        np.maximum.reduce([micro_contacts, macro["edge"] * 0.72, traces * 0.65, cal_ring * 0.70]),
        0.0,
        1.0,
    )
    rough_ceramic = 0.64 + 0.16 * (1.0 - ceramic_noise) + 0.08 * copy_err_mask + 0.06 * grime_streaks
    rough_metal = 0.22 + 0.12 * dust_speck
    roughness = core.lerp(rough_ceramic, rough_metal, metal_expo)
    roughness = core.lerp(roughness, 0.88, total_seam)
    roughness = core.clamp(roughness, 0.18, 0.92)

    metal_ceramic = 0.12 + 0.10 * ceramic_noise * (1.0 - copy_err_mask * 0.5)
    metal_contacts = 0.82 + 0.12 * dust_speck
    metalness = core.lerp(metal_ceramic, metal_contacts, metal_expo)
    metalness = core.lerp(metalness, 0.08, total_seam)
    metalness = core.clamp(metalness, 0.06, 0.94)

    hull_orm = core.pack_orm(ao, roughness, metalness)
    return core.to_rgb_u8(albedo), hull_normal, hull_orm


def _make_detail_normal() -> np.ndarray:
    """Crisp micro-hex sub-lattice, etched diagnostic bus traces, sensor sockets & ceramic grain."""
    size = 512
    u, v = core.coords(size)

    # 1. Crisp micro-hex sub-lattice (16x18 regular-aspect periodic hexes)
    mhex = core.hex_layout(size, cols=16, rows=18, bevel_px=2, groove_px=2, seed=883)

    # 2. Tiny circular probe sensor sockets inside alternating micro-hexes
    fx = mhex["fx"] * 2.0 - 1.0
    fy = mhex["fy"] * 2.0 - 1.0
    r = np.sqrt(fx * fx + fy * fy)
    has_socket = (core.panel_rand(mhex["cell_id"], seed=887) < 0.45).astype(np.float32)
    socket_ring = (1.0 - core.smoothstep(0.06, 0.14, np.abs(r - 0.36))) * has_socket
    socket_pit = (1.0 - core.smoothstep(0.20, 0.28, r)) * has_socket

    # 3. Etched micro-diagnostic bus traces
    tu = 1.0 - core.smoothstep(0.04, 0.10, np.abs(np.mod(u * 32.0, 1.0) - 0.5) * 2.0)
    tv = 1.0 - core.smoothstep(0.04, 0.10, np.abs(np.mod(v * 32.0, 1.0) - 0.5) * 2.0)
    gate = core.smoothstep(0.55, 0.65, core.fbm(size, base_freq=8, octaves=2, seed=893))
    bus = np.maximum(tu * gate, tv * (1.0 - gate)) * (1.0 - mhex["seam"]) * 0.45

    # 4. Fine brushed ceramic-alloy surface grain
    grain = core.directional_grain(size, freq_x=48, freq_y=12, octaves=3, seed=899)

    dh = (
        0.48
        + mhex["height"] * 0.32
        + socket_ring * 0.12
        - socket_pit * 0.14
        - bus * 0.12
        + (grain - 0.5) * 0.10
    )
    return core.height_to_normal(core.clamp(dh, 0.0, 1.0), strength=3.3)


def _make_emissive() -> np.ndarray:
    """Precision glowing teal optical aperture rings, hex telemetry matrices & amber copy-error cells."""
    size = 512
    hx = core.hex_layout(size, cols=8, rows=10, bevel_px=3, groove_px=3, seed=907)
    cid = hx["cell_id"]
    dist = hx["dist"]
    fx = hx["fx"] * 2.0 - 1.0
    fy = hx["fy"] * 2.0 - 1.0
    r = np.sqrt(fx * fx + fy * fy)

    # Assign each hex cell an operational role (balanced for ~0.50 mean luma!):
    # 0..0.44: Luminous concentric Cyclops optical aperture rings with radiant iris chamber
    # 0.44..0.92: Crisp horizontal telemetry data matrix / diagnostic bars over backlit display
    # 0.92..1.00: Dim standby diagnostic bay with glowing perimeter frame
    role = core.panel_rand(cid, seed=911)
    is_optic = (role < 0.44).astype(np.float32)
    is_matrix = ((role >= 0.44) & (role < 0.92)).astype(np.float32)
    is_copy_err = (core.panel_rand(cid, seed=919) < 0.18).astype(np.float32)
    cell_lum = core.panel_rand(cid, seed=929, lo=0.82, hi=1.00)

    inside = 1.0 - core.smoothstep(0.82, 0.89, dist)

    # 1. Optical aperture rings: luminous glowing iris lens + bright dual rings + central pupil
    iris_outer = 1.0 - core.smoothstep(0.10, 0.19, np.abs(r - 0.56))
    iris_inner = 1.0 - core.smoothstep(0.24, 0.34, r)
    iris_field = core.clamp(1.0 - r * 0.48, 0.52, 0.90) * (1.0 - core.smoothstep(0.76, 0.86, dist))
    ang = np.arctan2(fy, fx)
    aperture_blades = 0.86 + 0.14 * np.cos(ang * 6.0)
    optic_lit = core.clamp(np.maximum(iris_field * 0.86, (iris_outer * 0.98 + iris_inner * 1.0) * aperture_blades), 0.0, 1.0) * inside

    # 2. Fractal hex-cell telemetry data matrices: bright segmented bars over glowing display glass
    bar_row = np.floor((fy + 0.85) * 4.0).astype(np.int32)
    bar_col = np.floor((fx + 0.85) * 2.2).astype(np.int32)
    bar_y = np.abs(np.mod((fy + 0.85) * 4.0, 1.0) - 0.5) * 2.0
    bar_x = np.abs(np.mod((fx + 0.85) * 2.2, 1.0) - 0.5) * 2.0
    seg_id = (cid * 37 + bar_row * 11 + bar_col * 5).astype(np.int32)
    seg_on = (core.panel_rand(seg_id, seed=937) > 0.12).astype(np.float32)
    seg_val = core.panel_rand(seg_id, seed=941, lo=0.84, hi=1.0)
    bar_mask = (1.0 - core.smoothstep(0.62, 0.78, bar_y)) * (1.0 - core.smoothstep(0.76, 0.90, bar_x))
    hex_rim_glow = core.smoothstep(0.70, 0.76, dist) * (1.0 - core.smoothstep(0.80, 0.87, dist)) * 0.95
    screen_bg = 0.56 * inside
    matrix_lit = core.clamp(np.maximum.reduce([screen_bg, bar_mask * seg_on * seg_val, hex_rim_glow]) * inside, 0.0, 1.0)

    # 3. Standby cells carry a crisp glowing perimeter trace + faint interior pulse
    dormant_lit = np.maximum(hex_rim_glow * 0.72, 0.30 * inside)

    lit = core.clamp(
        optic_lit * is_optic + matrix_lit * is_matrix + dormant_lit * (1.0 - is_optic - is_matrix),
        0.0,
        1.0,
    )

    # Palette: luminous teal-cyan optical white + occasional warm-amber copy-error cells
    c_teal = core.rgb(0.76, 0.98, 1.00)
    c_pale = core.rgb(0.94, 0.99, 1.00)
    c_amber_err = core.rgb(1.00, 0.86, 0.56)
    c_frame = core.rgb(0.08, 0.10, 0.12)

    glow_col = core.mix_rgb(c_teal, c_pale, core.smoothstep(0.55, 0.96, optic_lit))
    glow_col = core.mix_rgb(glow_col, c_amber_err, is_copy_err * 0.88)
    glow_col = glow_col * cell_lum[..., None]

    out = core.mix_rgb(c_frame, glow_col, lit)
    return core.to_rgb_u8(core.clamp(out, 0.0, 1.0))


def _make_glaze() -> np.ndarray:
    """Hex-tiled optical collector glass array with concentric aperture lens rings & dark hex struts."""
    size = 512
    hx = core.hex_layout(size, cols=6, rows=6, bevel_px=3, groove_px=5, seed=947)
    dist = hx["dist"]
    cid = hx["cell_id"]
    fx = hx["fx"] * 2.0 - 1.0
    fy = hx["fy"] * 2.0 - 1.0
    r = np.sqrt(fx * fx + fy * fy)

    # Crisp dark structural hex struts + inner metallic bezel ring
    strut = core.smoothstep(0.84, 0.90, dist)
    bezel = core.smoothstep(0.76, 0.82, dist) * (1.0 - strut)

    # Concentric optical aperture lens rings + precision crosshair inside each collector lens
    ring1 = 1.0 - core.smoothstep(0.025, 0.055, np.abs(r - 0.62))
    ring2 = 1.0 - core.smoothstep(0.020, 0.048, np.abs(r - 0.36))
    pupil = 1.0 - core.smoothstep(0.14, 0.20, r)
    tick_x = (1.0 - core.smoothstep(0.015, 0.032, np.abs(fy))) * (1.0 - core.smoothstep(0.68, 0.74, np.abs(fx)))
    tick_y = (1.0 - core.smoothstep(0.015, 0.032, np.abs(fx))) * (1.0 - core.smoothstep(0.68, 0.74, np.abs(fy)))
    reticle = np.maximum(tick_x, tick_y) * core.smoothstep(0.16, 0.22, r)

    # Subtle sub-hex collector grid inside the glass
    sub_hex = core.hex_layout(size, cols=18, rows=18, bevel_px=1, groove_px=1, seed=953)
    cell_var = core.panel_rand(cid, seed=967, lo=0.78, hi=1.02)

    # Specular curved-lens Fresnel sheen
    lens_dome = core.clamp(1.0 - r * 0.45, 0.2, 1.0)
    glint = np.exp(-((fx + 0.24) ** 2 + (fy + 0.24) ** 2) * 7.5) * 0.32

    c_glass_deep = core.rgb(0.32, 0.56, 0.60)
    c_glass_hi = core.rgb(0.72, 0.94, 0.96)
    c_ring_lit = core.rgb(0.88, 0.99, 1.00)
    c_bezel = core.rgb(0.34, 0.38, 0.40)
    c_strut = core.rgb(0.10, 0.12, 0.14)

    glass = core.mix_rgb(c_glass_deep, c_glass_hi, lens_dome * 0.68 + (1.0 - sub_hex["seam"]) * 0.14)
    glass = glass * cell_var[..., None]
    glass = core.mix_rgb(glass, c_ring_lit, core.clamp(ring1 * 0.75 + ring2 * 0.85 + pupil * 0.60 + reticle * 0.50, 0.0, 1.0))
    glass = core.clamp(glass + glint[..., None], 0.0, 1.0)
    glass = core.mix_rgb(glass, c_bezel, bezel * 0.85)
    out = core.mix_rgb(glass, c_strut, strut * 0.95)
    return core.to_rgb_u8(core.clamp(out, 0.0, 1.0))


def generate(out_dir: str | Path) -> Dict[str, Dict[str, float]]:
    """Generate and save all 6 seamless texture maps for The Assembly."""
    hull_albedo, hull_normal, hull_orm = _make_hull()
    maps = {
        "hull_albedo": hull_albedo,
        "hull_normal": hull_normal,
        "hull_orm": hull_orm,
        "detail_normal": _make_detail_normal(),
        "emissive": _make_emissive(),
        "glaze": _make_glaze(),
    }
    return core.save_faction_maps(out_dir, maps)
