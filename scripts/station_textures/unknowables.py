"""The Unknowables — 3D Hyper-Geometry Crystal Mandala & Lensing Constellation textures.

Visual charter: docs/FactionExamples/07-unknowables-station.png
- hull: Razor-crisp faceted geometric obsidian & precision interlocking
  sacred-geometry tessellation (triangular/hexagonal/rhombic prism facets with
  ultra-sharp beveled ridges), mirror-gloss low-roughness planar faces contrasted
  against finely etched metallic gold/cyan hairline rune channels.
- detail_normal: Ultra-fine laser-etched geometric interference lines,
  micro-faceted crystalline cleavage planes, concentric sacred-geometry compass
  engravings.
- emissive: Luminous precision phase-grid interference lattices, concentric
  mandala light rings, prismatic crystalline filaments & hairline golden/cyan
  geometric glyphs (also sampled by the animated RIMWARD_FIELD shader!).
- glaze: Faceted crystalline diffraction glass with razor-sharp golden
  geometric lattice edges & internal prismatic sheen.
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

    # 1. Precision interlocking hexagonal / triangular / rhombic crystal prism tessellation
    # 6x6 regular-aspect periodic hex mandala cells, each faceted into 6 crisp prism triangles!
    hx = core.hex_layout(size, cols=6, rows=6, bevel_px=4, groove_px=2, seed=701)
    dist = hx["dist"]
    cid = hx["cell_id"]
    fx = hx["fx"] * 2.0 - 1.0  # [-1, 1] inside each crystal prism cell
    fy = hx["fy"] * 2.0 - 1.0
    r = np.sqrt(fx * fx + fy * fy)
    ang = np.arctan2(fy, fx)

    # 6 triangular crystal prism sectors per hex + crisp radial cleavage ridges
    sec_f = (ang + math.pi) / (math.pi / 3.0)  # [0, 6)
    sec_i = np.floor(sec_f).astype(np.int32) % 6
    sec_edge = np.abs(sec_f - np.floor(sec_f) - 0.5) * 2.0  # 1 at radial ridge, 0 at sector center
    radial_ridge = core.smoothstep(0.88, 0.985, sec_edge) * (1.0 - core.smoothstep(0.92, 0.99, dist))

    # Stepped inner diamond/rhombic crystal crown facet + flat apex table
    table_mask = 1.0 - core.smoothstep(0.32, 0.36, dist)
    crown_ridge = core.smoothstep(0.32, 0.35, dist) * (1.0 - core.smoothstep(0.36, 0.39, dist))
    outer_bevel_ridge = core.smoothstep(0.84, 0.90, dist) * (1.0 - core.smoothstep(0.93, 0.98, dist))

    # Planar crystal pyramid slope per sector (creates crisp faceted specular flashes!)
    # Project (fx, fy) along the sector normal direction so each of the 6 faces is a true flat plane!
    sec_mid_ang = (sec_i.astype(np.float32) + 0.5) * (math.pi / 3.0) - math.pi
    proj = np.maximum(0.0, fx * np.cos(sec_mid_ang) + fy * np.sin(sec_mid_ang))
    facet_id = (cid * 7 + sec_i + 1).astype(np.int32)
    facet_tilt = core.panel_rand(facet_id, seed=709, lo=0.88, hi=1.08)
    pyramid_h = np.minimum(0.92, (1.0 - proj * 0.58) * facet_tilt)
    # Flatten the crown table cleanly at the center of each prism
    crystal_h = np.where(dist < 0.34, 0.88 + 0.08 * core.panel_rand(cid, seed=719), pyramid_h * 0.86)
    # Sharp diamond-cut outer facet groove between crystal cells
    crystal_h = crystal_h * (1.0 - hx["seam"] * 0.52)

    # 2. Interlocking sacred-geometry rhombic / hexagram hairline rune channels (100% periodic)
    # Diagonal rhombic lattice + inscribed sacred compass circles + tick glyphs
    d1 = np.abs(np.mod((u + v) * 6.0, 1.0) - 0.5) * 2.0
    d2 = np.abs(np.mod((u - v) * 6.0, 1.0) - 0.5) * 2.0
    rhomb_line = np.maximum(
        1.0 - core.smoothstep(0.008, 0.022, d1),
        1.0 - core.smoothstep(0.008, 0.022, d2),
    )
    compass_ring1 = 1.0 - core.smoothstep(0.012, 0.028, np.abs(r - 0.62))
    compass_ring2 = 1.0 - core.smoothstep(0.010, 0.024, np.abs(r - 0.24))
    # Tiny sacred-geometry compass tick marks on outer compass ring
    ticks = (
        (1.0 - core.smoothstep(0.02, 0.06, np.abs(r - 0.62)))
        * core.smoothstep(0.84, 0.94, np.abs(np.cos(ang * 12.0)))
    )
    # Split hairline runes into golden geometric lines vs cyan interference hairline traces
    gold_rune = core.clamp(
        np.maximum.reduce([outer_bevel_ridge * 0.85, crown_ridge * 0.95, compass_ring1 * 0.90, ticks]),
        0.0,
        1.0,
    )
    cyan_rune = core.clamp(
        np.maximum.reduce([rhomb_line * 0.72, compass_ring2 * 0.95, radial_ridge * 0.55]),
        0.0,
        1.0,
    )
    any_rune = core.clamp(np.maximum(gold_rune, cyan_rune), 0.0, 1.0)

    # Assemble razor-sharp crystalline heightfield (zero noisy blobbiness!)
    h = crystal_h + outer_bevel_ridge * 0.05 + crown_ridge * 0.04
    # Laser-etch crisp recessed hairline rune channels into the obsidian facets
    h -= (compass_ring1 * 0.08 + compass_ring2 * 0.08 + rhomb_line * 0.06 + ticks * 0.05)
    # Ultra-subtle crystalline sheen variation only
    micro_sheen = core.fbm(size, base_freq=16, octaves=2, seed=727)
    h += (micro_sheen - 0.5) * 0.008
    h = core.clamp(h, 0.0, 1.0)

    hull_normal = core.height_to_normal(h, strength=4.8)
    ao = core.height_to_ao(h, radii=(2, 7, 16), strength=1.05, floor=0.42)
    ao = core.clamp(ao * (1.0 - hx["seam"] * 0.26), 0.42, 1.0)

    # Neutral-bright faceted obsidian modulation (mean ~0.79, floor >= 0.44) so mirror-gloss
    # dark obsidian (#161424) & slate-indigo (#363056) vertex colors flash with crisp facets!
    facet_tone = core.panel_rand(facet_id, seed=733, lo=0.72, hi=0.92)
    c_obs_a = core.rgb(0.74, 0.74, 0.82)
    c_obs_b = core.rgb(0.86, 0.87, 0.94)
    c_gold_rune = core.rgb(0.99, 0.93, 0.74)
    c_cyan_rune = core.rgb(0.76, 0.97, 1.00)
    c_seam = core.rgb(0.45, 0.44, 0.52)

    albedo = core.mix_rgb(c_obs_a, c_obs_b, core.clamp((facet_tone - 0.70) / 0.24, 0.0, 1.0))
    # Subtle facet gradient from apex to rim so crystal prisms look optically cut
    albedo = albedo * (0.92 + 0.12 * (1.0 - dist[..., None] * 0.65) + 0.06 * table_mask[..., None])
    # Razor-bright gold & cyan laser-etched sacred-geometry rune channels
    albedo = core.mix_rgb(albedo, c_cyan_rune, cyan_rune * 0.78)
    albedo = core.mix_rgb(albedo, c_gold_rune, gold_rune * 0.88)
    albedo = core.mix_rgb(albedo, c_seam, hx["seam"] * 0.80 * (1.0 - gold_rune))
    albedo = albedo * (0.80 + 0.20 * ao[..., None])
    albedo = core.clamp(albedo, 0.44, 0.99)

    # ORM: ultra-mirror-gloss planar crystal faces (0.14..0.22) vs finely etched metallic runes
    roughness = 0.15 + 0.07 * (1.0 - facet_tone)
    roughness = core.lerp(roughness, 0.28, any_rune * 0.75)
    roughness = core.lerp(roughness, 0.58, hx["seam"])
    roughness = core.clamp(roughness, 0.14, 0.72)

    metalness = 0.34 + 0.14 * table_mask
    metalness = core.lerp(metalness, 0.94, gold_rune)
    metalness = core.lerp(metalness, 0.84, cyan_rune * (1.0 - gold_rune))
    metalness = core.lerp(metalness, 0.12, hx["seam"])
    metalness = core.clamp(metalness, 0.10, 0.95)

    hull_orm = core.pack_orm(ao, roughness, metalness)
    return core.to_rgb_u8(albedo), hull_normal, hull_orm


def _make_detail_normal() -> np.ndarray:
    """Laser-etched geometric interference lines, crystalline cleavage planes & compass engravings."""
    size = 512
    u, v = core.coords(size)

    # 1. Micro-faceted hexagonal/triangular crystalline cleavage planes (12x12)
    mhex = core.hex_layout(size, cols=12, rows=12, bevel_px=2, groove_px=1, seed=739)
    fx = mhex["fx"] * 2.0 - 1.0
    fy = mhex["fy"] * 2.0 - 1.0
    r = np.sqrt(fx * fx + fy * fy)
    ang = np.arctan2(fy, fx)

    # Crisp radial triangular micro-cleavage slopes
    sec = np.floor((ang + math.pi) / (math.pi / 3.0))
    sec_ang = (sec + 0.5) * (math.pi / 3.0) - math.pi
    cleave = 1.0 - np.maximum(0.0, fx * np.cos(sec_ang) + fy * np.sin(sec_ang)) * 0.5

    # 2. Concentric sacred-geometry compass engravings inside cells
    comp1 = 1.0 - core.smoothstep(0.025, 0.06, np.abs(r - 0.64))
    comp2 = 1.0 - core.smoothstep(0.020, 0.05, np.abs(r - 0.34))

    # 3. Ultra-fine laser-etched geometric interference wave lines (100% periodic)
    interf_a = np.sin(2.0 * math.pi * (u * 24.0 + v * 24.0))
    interf_b = np.sin(2.0 * math.pi * (u * 24.0 - v * 24.0))
    laser_grid = core.smoothstep(0.88, 0.98, np.maximum(np.abs(interf_a), np.abs(interf_b)))

    dh = (
        0.50
        + (cleave - 0.72) * 0.28
        - (comp1 * 0.16 + comp2 * 0.14)
        - laser_grid * 0.10
        - mhex["seam"] * 0.18
    )
    return core.height_to_normal(core.clamp(dh, 0.0, 1.0), strength=3.2)


def _make_emissive() -> np.ndarray:
    """Precision phase-grid interference lattices, concentric mandala rings & crystalline filaments.

    Designed to shine both on crystal vault cores AND as the animated RIMWARD_FIELD shader map!
    """
    size = 512
    u, v = core.coords(size)

    # 1. 4x4 periodic crystalline mandala lattice
    cols = 4
    fx = (np.mod(u * cols, 1.0) - 0.5) * 2.0  # [-1, 1]
    fy = (np.mod(v * cols, 1.0) - 0.5) * 2.0
    r = np.sqrt(fx * fx + fy * fy)
    ang = np.arctan2(fy, fx)

    # Concentric mandala light rings & harmonic radial interference wave
    ring1 = 1.0 - core.smoothstep(0.018, 0.052, np.abs(r - 0.86))
    ring2 = 1.0 - core.smoothstep(0.016, 0.048, np.abs(r - 0.58))
    ring3 = 1.0 - core.smoothstep(0.016, 0.045, np.abs(r - 0.30))
    core_star = np.exp(-r * r * 14.0)

    # Hexagram / 6-point crystal star wireframe filaments inside each mandala cell
    d_hex1 = np.abs(np.cos(ang * 3.0))
    star_spoke = (1.0 - core.smoothstep(0.015, 0.048, np.abs(np.sin(ang * 3.0)) * r)) * (1.0 - core.smoothstep(0.86, 0.94, r))
    # Inscribed diamond + rotated square sacred-geometry wireframe
    dia = np.abs(fx) + np.abs(fy)
    dia_wire = 1.0 - core.smoothstep(0.018, 0.052, np.abs(dia - 0.86))
    sq_wire = 1.0 - core.smoothstep(0.018, 0.050, np.abs(np.maximum(np.abs(fx), np.abs(fy)) - 0.62))

    # 2. Periodic global phase-grid interference waves & crystalline lattice chords
    diag1 = 1.0 - core.smoothstep(0.025, 0.070, np.abs(np.mod((u + v) * 8.0, 1.0) - 0.5) * 2.0)
    diag2 = 1.0 - core.smoothstep(0.025, 0.070, np.abs(np.mod((u - v) * 8.0, 1.0) - 0.5) * 2.0)
    lattice_wire = np.maximum(diag1, diag2)

    # Harmonic wave interference shimmer across the phase field
    wave1 = np.sin(2.0 * math.pi * (u * 8.0 + v * 4.0))
    wave2 = np.sin(2.0 * math.pi * (u * 4.0 - v * 8.0))
    wave3 = np.cos(2.0 * math.pi * (r * 3.0))
    phase_shimmer = core.clamp((wave1 * wave2 * 0.5 + 0.5) * 0.45 + (wave3 * 0.5 + 0.5) * 0.30, 0.0, 1.0)

    # Corner junction starbursts at periodic cell corners (|fx|~1, |fy|~1)
    c_r = np.sqrt((1.0 - np.abs(fx)) ** 2 + (1.0 - np.abs(fy)) ** 2)
    corner_node = np.exp(-c_r * c_r * 16.0) * 0.85

    # Glyph micro-ticks along ring2
    glyph_ticks = (1.0 - core.smoothstep(0.03, 0.07, np.abs(r - 0.58))) * core.smoothstep(0.75, 0.92, d_hex1)

    # Combine crisp golden mandala structures vs electric cyan/violet interference filaments
    gold_fil = core.clamp(
        np.maximum.reduce([ring1 * 0.92, ring3 * 0.95, dia_wire * 0.88, core_star, corner_node, glyph_ticks]),
        0.0,
        1.0,
    )
    cyan_fil = core.clamp(
        np.maximum.reduce([ring2 * 0.90, sq_wire * 0.82, star_spoke * 0.85, lattice_wire * 0.72]),
        0.0,
        1.0,
    )

    c_void = core.rgb(0.07, 0.07, 0.13)
    c_phase_violet = core.rgb(0.36, 0.28, 0.64)
    c_cyan_hi = core.rgb(0.74, 0.96, 1.00)
    c_gold_hi = core.rgb(1.00, 0.94, 0.76)

    # Soft luminous phase interference halo behind the razor-sharp filaments
    halo = core.periodic_blur(np.maximum(gold_fil, cyan_fil), 4.0)
    out = core.mix_rgb(c_void, c_phase_violet, core.clamp(phase_shimmer * 0.52 + halo * 0.70, 0.0, 1.0))
    out = core.mix_rgb(out, c_cyan_hi, cyan_fil * 0.92)
    out = core.mix_rgb(out, c_gold_hi, gold_fil * 0.96)
    return core.to_rgb_u8(core.clamp(out, 0.0, 1.0))


def _make_glaze() -> np.ndarray:
    """Faceted crystalline diffraction glass with razor-sharp golden lattice edges & prismatic sheen."""
    size = 512
    u, v = core.coords(size)

    # Sharp faceted hex-triangle diffraction crystal array (6x6)
    hx = core.hex_layout(size, cols=6, rows=6, bevel_px=2, groove_px=3, seed=769)
    fx = hx["fx"] * 2.0 - 1.0
    fy = hx["fy"] * 2.0 - 1.0
    r = np.sqrt(fx * fx + fy * fy)
    ang = np.arctan2(fy, fx)

    sec_f = (ang + math.pi) / (math.pi / 3.0)
    sec_i = np.floor(sec_f).astype(np.int32) % 6
    sec_edge = np.abs(sec_f - np.floor(sec_f) - 0.5) * 2.0
    radial_rib = core.smoothstep(0.90, 0.985, sec_edge)

    facet_id = (hx["cell_id"] * 7 + sec_i + 1).astype(np.int32)
    prism_hue = core.panel_rand(facet_id, seed=773, lo=0.0, hi=1.0)
    facet_lum = core.panel_rand(facet_id, seed=787, lo=0.58, hi=0.95)

    # Internal diffraction interference sheen across each prism facet
    diffr = 0.5 + 0.5 * np.sin((u * 12.0 + v * 6.0 + prism_hue * 2.0) * math.pi)
    spec = np.exp(-((r - 0.35) ** 2) * 14.0) * 0.25

    c_deep = core.rgb(0.24, 0.26, 0.46)
    c_cyan = core.rgb(0.66, 0.92, 1.00)
    c_violet = core.rgb(0.76, 0.62, 0.98)
    c_champ = core.rgb(0.98, 0.92, 0.76)
    c_gold_rib = core.rgb(0.95, 0.84, 0.52)
    c_rib_edge = core.rgb(0.14, 0.12, 0.20)

    prism = core.mix_rgb(c_cyan, c_violet, prism_hue)
    prism = core.mix_rgb(prism, c_champ, core.smoothstep(0.65, 0.96, diffr) * 0.42)
    glass = core.mix_rgb(c_deep, prism, facet_lum) + spec[..., None]

    # Razor-sharp golden geometric lattice edges framed by dark crystal bevels
    outer_rib = hx["seam"]
    inner_ring = 1.0 - core.smoothstep(0.025, 0.055, np.abs(r - 0.44))
    gold_edge = core.clamp(np.maximum.reduce([hx["edge"] * 0.92, radial_rib * 0.85, inner_ring * 0.85]), 0.0, 1.0)

    out = core.mix_rgb(glass, c_rib_edge, outer_rib * 0.90)
    out = core.mix_rgb(out, c_gold_rib, gold_edge * 0.88)
    return core.to_rgb_u8(core.clamp(out, 0.0, 1.0))


def generate(out_dir: str | Path) -> Dict[str, Dict[str, float]]:
    """Generate and save all 6 seamless texture maps for The Unknowables."""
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
