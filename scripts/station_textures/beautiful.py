"""The Beautiful Ones — Living Biomorphic Coral-Reef Archipelago & Tidal Lagoon textures.

Visual charter: docs/FactionExamples/06-beautiful-ones-station.png
- hull: Living biomorphic carapace — cellular porous coral-bone Voronoi
  micro-architecture overlaid with sinuous flowing nacreous shell growth-rings
  & dendritic bone ridges, pearlescent glossy crest highlights vs recessed
  velvety matte pores, subtle iridescent lavender/sea-jade/rose-pearl ripples.
- detail_normal: Fine organic pearlescent nacre scales, microscopic coral pores,
  flowing cellular tissue striations.
- emissive: Luminous branching bioluminescent nerve-vein networks with glowing
  spore-node clusters and warm golden hearth membrane cells pulsing amidst dark
  organic dermal tissue.
- glaze: Shimmering turquoise tidal lagoon caustic wave web + translucent
  veined sea-glass conservatory membrane ribs.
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

    # Organic periodic domain warp so ZERO straight lines or mechanical seams exist
    wu, wv = core.warp_coords(size, freq=3, amp=0.072, octaves=3, seed=601)
    wu2, wv2 = core.warp_coords(size, freq=6, amp=0.032, octaves=2, seed=607)

    # 1. Cellular porous coral-bone Voronoi trabeculae (macro arches + mid pores + micro alveoli)
    w1_f1, w1_edge, w1_id = core.worley(size, cells=7, jitter=0.92, seed=613)
    w2_f1, w2_edge, _ = core.worley(size, cells=16, jitter=0.90, seed=619)
    w3_f1, _, _ = core.worley(size, cells=34, jitter=0.92, seed=631)

    m_f1 = core.sample_periodic(w1_f1, wu, wv)
    m_edge = core.sample_periodic(w1_edge, wu, wv)
    p_f1 = core.sample_periodic(w2_f1, wu2, wv2)
    p_edge = core.sample_periodic(w2_edge, wu2, wv2)
    micro_f1 = core.sample_periodic(w3_f1, wu2, wv2)

    # Sculpted bone trabeculae ribs (smooth rounded coral arches surrounding recessed alveoli)
    bone_arch = 1.0 - core.smoothstep(0.02, 0.22, m_edge)
    bone_crest = 1.0 - core.smoothstep(0.01, 0.09, m_edge)
    mid_rib = 1.0 - core.smoothstep(0.02, 0.16, p_edge)

    # Recessed velvety coral pores inside cell interiors (suppressed on solid bone arches)
    pore_mid = core.smoothstep(0.32, 0.05, p_f1) * (1.0 - bone_arch * 0.85)
    pore_micro = core.smoothstep(0.28, 0.04, micro_f1) * (1.0 - bone_crest * 0.80)
    alveoli_cup = core.smoothstep(0.46, 0.06, m_f1) * (1.0 - bone_arch)

    # 2. Sinuous flowing nacreous shell growth-rings & dendritic bone ridges
    flow_warp = core.fbm(size, base_freq=3, octaves=4, persistence=0.52, seed=641)
    ring_phase = (wv * 5.0 + wu * 2.0 + flow_warp * 1.45) * (2.0 * math.pi)
    growth_wave = 0.5 + 0.5 * np.sin(ring_phase)
    # Asymmetric overlapping nacreous shell lamellae profile
    nacre_step = core.smoothstep(0.10, 0.72, growth_wave) * (1.0 - 0.35 * core.smoothstep(0.76, 0.98, growth_wave))
    nacre_fine = 0.5 + 0.5 * np.sin(ring_phase * 3.0 + flow_warp * 4.0)

    dendrite_raw = core.ridged_fbm(size, base_freq=5, octaves=5, persistence=0.52, sharpness=2.8, seed=647)
    dendrite = core.sample_periodic(dendrite_raw, wu, wv)
    dendrite_vein = core.smoothstep(0.56, 0.90, dendrite)

    # 3. Assemble lush organic biomorphic coral-bone heightfield
    # Balance sweeping nacreous conch growth-rings & dendritic bone ridges with cellular coral pores
    h = 0.40 + nacre_step * 0.24 + nacre_fine * 0.055
    h += bone_arch * 0.19 + bone_crest * 0.09 + mid_rib * 0.07
    h += dendrite_vein * 0.15 * (0.55 + 0.45 * bone_arch)
    h -= alveoli_cup * 0.15 + pore_mid * 0.15 + pore_micro * 0.08
    h = core.clamp(h, 0.0, 1.0)

    hull_normal = core.height_to_normal(h, strength=4.1)
    ao = core.height_to_ao(h, radii=(3, 9, 22), strength=1.22, floor=0.40)

    # Recessed velvety pore mask for crisp material & color contrast
    pore_mask = core.clamp(pore_mid * 0.72 + alveoli_cup * 0.55 + pore_micro * 0.42, 0.0, 1.0)
    crest_mask = core.clamp(bone_arch * 0.75 + bone_crest * 0.50 + dendrite_vein * 0.45, 0.0, 1.0)

    # 4. Neutral-bright iridescent pearlescent albedo (mean ~0.81, floor >= 0.44)
    # Subtle lavender / sea-jade / rose-pearl iridescence that enriches nacre, jade, indigo & coral VCs!
    irid_field = core.fbm(size, base_freq=4, octaves=4, seed=653)
    irid_band = 0.5 + 0.5 * np.sin(ring_phase * 1.0 + irid_field * 5.2)
    irid_band2 = 0.5 + 0.5 * np.cos(ring_phase * 0.5 - irid_field * 4.4)

    c_nacre = core.rgb(0.92, 0.91, 0.95)
    c_lavender = core.rgb(0.84, 0.80, 0.94)
    c_seajade = core.rgb(0.76, 0.90, 0.90)
    c_rose = core.rgb(0.93, 0.82, 0.87)
    c_pore_deep = core.rgb(0.52, 0.49, 0.60)
    c_bone_hi = core.rgb(0.97, 0.96, 0.98)

    albedo = core.mix_rgb(c_lavender, c_seajade, irid_band)
    albedo = core.mix_rgb(albedo, c_rose, core.smoothstep(0.55, 0.92, irid_band2) * 0.48)
    albedo = core.mix_rgb(albedo, c_nacre, 0.38 + 0.25 * nacre_step)
    # Bright glossy pearlescent bone arches & dendritic crests
    albedo = core.mix_rgb(albedo, c_bone_hi, crest_mask * 0.55)
    # Velvety deeper organic pores so close-up coral texture pops richly
    albedo = core.mix_rgb(albedo, c_pore_deep, pore_mask * 0.76)
    albedo = albedo * (0.74 + 0.26 * ao[..., None])
    albedo = core.clamp(albedo, 0.44, 0.98)

    # ORM: smooth pearlescent wet nacre crests (0.16..0.28) vs velvety matte coral pores (0.70..0.88)
    roughness = 0.34 - 0.16 * crest_mask + 0.44 * pore_mask + 0.08 * (1.0 - nacre_step)
    roughness = core.clamp(roughness, 0.15, 0.90)

    # Organic bio-shell: very low metalness in pores, gentle pearlescent specular sheen on nacre ridges
    metalness = 0.07 + 0.20 * crest_mask + 0.06 * nacre_step - 0.04 * pore_mask
    metalness = core.clamp(metalness, 0.05, 0.34)

    hull_orm = core.pack_orm(ao, roughness, metalness)
    return core.to_rgb_u8(albedo), hull_normal, hull_orm


def _make_detail_normal() -> np.ndarray:
    """Fine organic pearlescent nacre scales, microscopic coral pores & cellular tissue striations."""
    size = 512
    wu, wv = core.warp_coords(size, freq=5, amp=0.055, octaves=3, seed=659)

    # 1. Microscopic porous coral alveoli (high-frequency Voronoi pores)
    pf1, pedge, _ = core.worley(size, cells=32, jitter=0.92, seed=661)
    pores = core.smoothstep(0.30, 0.05, core.sample_periodic(pf1, wu, wv))
    cell_walls = 1.0 - core.smoothstep(0.02, 0.14, core.sample_periodic(pedge, wu, wv))

    # 2. Fine overlapping pearlescent nacre scale ripples
    u, v = core.coords(size)
    flow = core.fbm(size, base_freq=6, octaves=3, seed=673)
    scales = 0.5 + 0.5 * np.sin((wv * 22.0 + wu * 8.0 + flow * 2.2) * (2.0 * math.pi))

    # 3. Flowing cellular tissue striations
    striations = core.sample_periodic(
        core.directional_grain(size, freq_x=10, freq_y=64, octaves=3, seed=677),
        wu,
        wv,
    )

    dh = (
        0.52
        + cell_walls * 0.16
        - pores * 0.24
        + (scales - 0.5) * 0.14
        + (striations - 0.5) * 0.14
    )
    return core.height_to_normal(core.clamp(dh, 0.0, 1.0), strength=3.2)


def _make_emissive() -> np.ndarray:
    """Luminous branching bioluminescent nerve-vein networks, spore-node clusters & golden hearth cells."""
    size = 512
    wu, wv = core.warp_coords(size, freq=3, amp=0.085, octaves=3, seed=683)
    wu2, wv2 = core.warp_coords(size, freq=7, amp=0.045, octaves=2, seed=691)

    # 1. Multi-scale organic vascular / nerve-vein branching web (Voronoi ridges + warped ridged fBm)
    f1_a, edge_a, cid_a = core.worley(size, cells=5, jitter=0.90, seed=701)
    f1_b, edge_b, cid_b = core.worley(size, cells=11, jitter=0.90, seed=709)
    _, edge_c, _ = core.worley(size, cells=22, jitter=0.92, seed=719)

    e_a = core.sample_periodic(edge_a, wu, wv)
    e_b = core.sample_periodic(edge_b, wu, wv)
    e_c = core.sample_periodic(edge_c, wu2, wv2)
    c_f1_a = core.sample_periodic(f1_a, wu, wv)
    c_f1_b = core.sample_periodic(f1_b, wu, wv)

    # Primary thick glowing nerve trunks, branching secondary veins & glowing fine capillaries
    vein_primary = 1.0 - core.smoothstep(0.015, 0.105, e_a)
    vein_halo = (1.0 - core.smoothstep(0.04, 0.24, e_a)) * 0.55
    vein_sec = (1.0 - core.smoothstep(0.012, 0.085, e_b)) * 0.85
    vein_cap = (1.0 - core.smoothstep(0.010, 0.065, e_c)) * 0.52

    # 2. Glowing bioluminescent spore-node clusters & warm golden hearth membrane cells
    is_hearth = (core.panel_rand(cid_a, seed=727) < 0.42).astype(np.float32)
    is_hearth_w = core.sample_periodic(is_hearth, wu, wv)
    spore_core = (1.0 - core.smoothstep(0.06, 0.22, c_f1_b)) * 0.92
    spore_cluster = (1.0 - core.smoothstep(0.14, 0.34, c_f1_b)) * 0.45
    hearth_cell = (1.0 - core.smoothstep(0.18, 0.48, c_f1_a)) * is_hearth_w * 0.78

    # Subtle pulsing membrane translucency across dark dermal tissue
    dermal_pulse = core.fbm(size, base_freq=8, octaves=4, seed=733)
    nerve_energy = core.clamp(
        np.maximum.reduce([vein_primary, vein_sec, vein_cap, spore_core, hearth_cell])
        + vein_halo * 0.35
        + spore_cluster * 0.28,
        0.0,
        1.0,
    )

    # Rich organic bioluminescent colors kept balanced across RGB so violet, lagoon-cyan
    # AND golden-hearth vertex colors all shine with vivid depth (and never blow out white!)
    c_dermal = core.rgb(0.09, 0.08, 0.14)
    c_dermal_mid = core.rgb(0.18, 0.20, 0.30)
    c_cyan_vein = core.rgb(0.76, 0.98, 1.00)
    c_orchid_vein = core.rgb(0.84, 0.72, 1.00)
    c_gold_hearth = core.rgb(1.00, 0.90, 0.64)

    bg = core.mix_rgb(c_dermal, c_dermal_mid, dermal_pulse * 0.65 + vein_halo * 0.45)
    vein_col = core.mix_rgb(c_orchid_vein, c_cyan_vein, core.smoothstep(0.25, 0.78, vein_primary + spore_core * 0.5))
    vein_col = core.mix_rgb(vein_col, c_gold_hearth, core.clamp(hearth_cell * 1.15 + spore_core * 0.45 * is_hearth_w, 0.0, 1.0))

    out = core.mix_rgb(bg, vein_col, nerve_energy)
    # Keep mean luma cleanly around ~0.46..0.54 (luminous veins amid dark living dermal gaps)
    return core.to_rgb_u8(core.clamp(out, 0.0, 1.0))


def _make_glaze() -> np.ndarray:
    """Shimmering turquoise tidal lagoon caustic wave web + translucent veined sea-glass ribs."""
    size = 512
    wu1, wv1 = core.warp_coords(size, freq=4, amp=0.068, octaves=3, seed=739)
    wu2, wv2 = core.warp_coords(size, freq=5, amp=0.055, octaves=3, seed=743)

    # 1. Overlapping dual-layer tidal lagoon refractive caustic interference web
    _, ce1, _ = core.worley(size, cells=7, jitter=0.90, seed=751)
    _, ce2, _ = core.worley(size, cells=12, jitter=0.88, seed=757)
    c1 = core.sample_periodic(ce1, wu1, wv1)
    c2 = core.sample_periodic(ce2, wu2, wv2)

    # Sharp sparkling caustic filaments along Voronoi cell ridges
    caustic_a = np.power(1.0 - core.smoothstep(0.0, 0.24, c1), 2.2)
    caustic_b = np.power(1.0 - core.smoothstep(0.0, 0.20, c2), 2.4)
    caustic_web = core.clamp(caustic_a * 0.85 + caustic_b * 0.68 + caustic_a * caustic_b * 0.55, 0.0, 1.0)

    # 2. Translucent veined sea-glass conservatory membrane ribs (organic bone filigree)
    _, rib_e, _ = core.worley(size, cells=5, jitter=0.86, seed=761)
    rib_w = core.sample_periodic(rib_e, wu1, wv1)
    rib_dark_edge = core.smoothstep(0.04, 0.09, rib_w) * (1.0 - core.smoothstep(0.11, 0.18, rib_w))
    rib_core = 1.0 - core.smoothstep(0.015, 0.065, rib_w)

    # Deep shallow-to-abyssal reef water modulation so lagoon reads like crystalline reef water
    # instead of blown-out flat white!
    depth_wave = core.fbm(size, base_freq=4, octaves=4, seed=769)
    reef_ripple = core.ridged_fbm(size, base_freq=9, octaves=3, sharpness=2.0, seed=773)

    c_deep_lagoon = core.rgb(0.18, 0.44, 0.52)
    c_mid_lagoon = core.rgb(0.36, 0.72, 0.78)
    c_caustic_hi = core.rgb(0.84, 0.98, 0.99)
    c_gold_sand = core.rgb(0.68, 0.84, 0.72)
    c_rib_pearl = core.rgb(0.76, 0.80, 0.88)
    c_rib_shadow = core.rgb(0.14, 0.26, 0.34)

    water = core.mix_rgb(c_deep_lagoon, c_mid_lagoon, 0.30 + 0.70 * depth_wave)
    water = core.mix_rgb(water, c_gold_sand, core.smoothstep(0.60, 0.90, depth_wave) * 0.28)
    water = water * (0.86 + 0.18 * reef_ripple[..., None])
    water = core.mix_rgb(water, c_caustic_hi, caustic_web * 0.82)

    # Apply subtle dark refraction border around sea-glass ribs, then pearlescent rib crest
    out = core.mix_rgb(water, c_rib_shadow, rib_dark_edge * 0.55)
    out = core.mix_rgb(out, c_rib_pearl, rib_core * 0.72)
    return core.to_rgb_u8(core.clamp(out, 0.0, 1.0))


def generate(out_dir: str | Path) -> Dict[str, Dict[str, float]]:
    """Generate and save all 6 seamless texture maps for The Beautiful Ones."""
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
