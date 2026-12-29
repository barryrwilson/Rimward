"""Gilded Chain — Imperial Obsidian & Burnished-Gold Auction Palace textures.

Visual charter: docs/FactionExamples/05-gilded-chain-station.png
- hull: Opulent coffered art-deco / imperial architectural panels with ornate
  recessed diamond & ogee-arch relief moldings, fine marble veining across satin
  lacquered surfaces, and hammered burnished-gold trim inlays (high metalness,
  low roughness) contrasted against satin obsidian/ivory panels.
- detail_normal: Delicate engraved filigree scrollwork, fine guilloche geometric
  hatching, and micro-beveled metallic trim seams.
- emissive: Ornate tall arched imperial palace gallery windows with delicate
  gilded latticework mullions, warm champagne chandelier shimmer & ballroom depth.
- glaze: Diamond-coffered palace dome lattice with gleaming metallic ribs &
  faceted turquoise/champagne panoramic gallery glass panes.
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

    # 1. Monumental 4x4 imperial coffered architectural cassette grid
    cols, rows = 4, 4
    gx = u * cols
    gy = v * rows
    ix = np.floor(gx).astype(np.int32) % cols
    iy = np.floor(gy).astype(np.int32) % rows
    fx = (gx - np.floor(gx)).astype(np.float32)
    fy = (gy - np.floor(gy)).astype(np.float32)
    cell_id = (iy * cols + ix + 1).astype(np.int32)

    # Local centered coordinates [-1, 1] inside each architectural cassette
    lx = (fx - 0.5) * 2.0
    ly = (fy - 0.5) * 2.0
    ax = np.abs(lx)
    ay = np.abs(ly)
    edge_dist = 1.0 - np.maximum(ax, ay)  # 0 at cassette border, 1 at center

    # Deep structural expansion groove + crisp outer beveled border frame
    outer_groove = 1.0 - core.smoothstep(0.012, 0.032, edge_dist)
    outer_frame = core.smoothstep(0.024, 0.055, edge_dist)

    # Recessed Art-Deco stepped inner coffer well
    coffer_well = core.smoothstep(0.14, 0.19, edge_dist)
    coffer_step2 = core.smoothstep(0.24, 0.28, edge_dist)

    # Ornate burnished-gold raised molding rib framing the coffer
    gold_outer_rib = (
        core.smoothstep(0.115, 0.138, edge_dist)
        * (1.0 - core.smoothstep(0.155, 0.180, edge_dist))
    )

    # Recessed Art-Deco imperial diamond & upright pointed-arch medallion inside each coffer
    diamond_d = ax * 0.92 + ay * 0.88
    # Upright pointed Art-Deco arch-octagon (cleanly symmetrical, apex pointing UP)
    arch_top_d = np.sqrt((ax * 1.15) ** 2 + np.maximum(0.0, -(ly - 0.14)) ** 2)
    oct_d = np.maximum(np.maximum(ax, ay) * 0.94, (ax + ay) * 0.68)
    parity = ((ix + iy) & 1).astype(np.float32)
    medallion_d = core.lerp(diamond_d, np.maximum(oct_d, arch_top_d * 0.86), parity)

    medallion_body = 1.0 - core.smoothstep(0.62, 0.68, medallion_d)
    medallion_inner = 1.0 - core.smoothstep(0.36, 0.42, medallion_d)
    gold_medallion_rim = (
        core.smoothstep(0.58, 0.62, medallion_d)
        * (1.0 - core.smoothstep(0.66, 0.70, medallion_d))
    )
    gold_inner_fillet = (
        core.smoothstep(0.33, 0.36, medallion_d)
        * (1.0 - core.smoothstep(0.39, 0.42, medallion_d))
    )

    # True overlapping lamellar imperial scallop scales (evaluates overlapping staggered rows
    # so upper courses cleanly drape over lower courses with zero horizontal clip lines!)
    sc_cols, sc_rows = 16, 16
    scale_dome = np.zeros((size, size), dtype=np.float32)
    scale_ridge = np.zeros((size, size), dtype=np.float32)
    gy_sc = v * sc_rows
    base_row = np.floor(gy_sc).astype(np.int32)
    for dr in (0, -1):
        rr = base_row + dr
        shift = (np.mod(rr, 2)).astype(np.float32) * 0.5
        s_fx = np.mod(u * sc_cols + shift, 1.0) - 0.5
        s_fy = gy_sc - rr.astype(np.float32)  # [0, 1) for dr=0, [1, 2) for dr=-1 (overlap below)
        # Smooth semicircular/pointed scallop tile overhanging slightly into next row
        sr = np.sqrt((s_fx * 1.92) ** 2 + (s_fy * 0.88) ** 2)
        in_tile = 1.0 - core.smoothstep(0.90, 1.00, sr)
        t_dome = core.clamp(1.0 - sr * 0.42, 0.0, 1.0) * in_tile
        t_ridge = core.smoothstep(0.78, 0.91, sr) * (1.0 - core.smoothstep(0.93, 1.01, sr))
        # Upper row (dr=-1) overlaps in front of lower row (dr=0) where inside tile
        if dr == 0:
            scale_dome = t_dome
            scale_ridge = t_ridge
        else:
            scale_dome = core.lerp(scale_dome, t_dome, in_tile)
            scale_ridge = core.lerp(scale_ridge, t_ridge, in_tile)
    in_scale_zone = coffer_well * (1.0 - medallion_body * 0.88)

    # Art-Deco sunburst corner flutes radiating from cassette center inside the medallion
    ang = np.arctan2(ly, lx)
    flutes = 0.5 + 0.5 * np.cos(ang * 16.0)
    sunburst = flutes * medallion_body * (1.0 - medallion_inner) * 0.55

    # Vertical fluted imperial pilasters along left/right frame borders + corner medallion bosses
    pilaster_zone = core.smoothstep(0.035, 0.055, 1.0 - ax) * (1.0 - core.smoothstep(0.105, 0.125, 1.0 - ax))
    pilaster_flute = (0.5 + 0.5 * np.cos(u * (2.0 * math.pi * cols * 18.0))) * pilaster_zone

    # Corner gold rosette boss at every 4-way cassette junction (100% periodic at u,v = k/4)
    c_dx = np.minimum(fx, 1.0 - fx)
    c_dy = np.minimum(fy, 1.0 - fy)
    c_dist = np.sqrt(c_dx * c_dx + c_dy * c_dy)
    corner_boss = 1.0 - core.smoothstep(0.045, 0.075, c_dist)
    corner_boss_rim = core.smoothstep(0.052, 0.068, c_dist) * (1.0 - core.smoothstep(0.072, 0.092, c_dist))

    # Fine satin marble veining via periodic domain-warped ridged fBm
    wu, wv = core.warp_coords(size, freq=4, amp=0.055, octaves=3, seed=501)
    vein_base = core.ridged_fbm(size, base_freq=5, octaves=5, persistence=0.52, sharpness=3.2, seed=507)
    vein = core.sample_periodic(vein_base, wu, wv)
    vein_fine = core.ridged_fbm(size, base_freq=12, octaves=4, persistence=0.5, sharpness=3.8, seed=519)
    marble_vein = core.smoothstep(0.68, 0.94, vein * 0.72 + vein_fine * 0.28)
    marble_cloud = core.fbm(size, base_freq=4, octaves=4, seed=523)

    # Hammered fine gold micro-texture for metallic inlays
    hammer_f1, _, _ = core.worley(size, cells=48, jitter=0.75, seed=533)
    hammer_bump = (1.0 - core.clamp(hammer_f1 * 1.4, 0.0, 1.0)) * 0.5

    # Combine gold inlay mask (strictly crisp architectural trim, bosses, and medallion rims)
    gold_mask = core.clamp(
        np.maximum.reduce([
            gold_outer_rib,
            gold_medallion_rim,
            gold_inner_fillet * 0.92,
            corner_boss,
            corner_boss_rim * 0.8,
            scale_ridge * in_scale_zone * 0.55,
        ]),
        0.0,
        1.0,
    )

    # Assemble rich architectural heightfield
    panel_elev = core.panel_rand(cell_id, seed=541, lo=0.78, hi=0.86)
    h = panel_elev * outer_frame
    h -= coffer_well * 0.18
    h -= coffer_step2 * 0.07
    h += in_scale_zone * (scale_dome * 0.10 + scale_ridge * 0.04)
    h += medallion_body * 0.14 + medallion_inner * 0.08 + sunburst * 0.045
    h += gold_outer_rib * 0.11 + gold_medallion_rim * 0.10 + gold_inner_fillet * 0.08
    h += pilaster_flute * 0.045
    h += corner_boss * 0.16 + corner_boss_rim * 0.06
    h -= outer_groove * 0.55
    # Subtle lacquer/marble relief + hammered gold micro-undulation
    h += (marble_vein - 0.3) * 0.018 * (1.0 - gold_mask)
    h += (hammer_bump - 0.25) * 0.014 * gold_mask
    h = core.clamp(h, 0.0, 1.0)

    # Tangent-space normal & baked crevice AO
    hull_normal = core.height_to_normal(h, strength=4.2)
    ao = core.height_to_ao(h, radii=(3, 9, 22), strength=1.15, floor=0.40)
    ao = core.clamp(ao * (1.0 - outer_groove * 0.28), 0.38, 1.0)

    # Neutral-bright albedo modulation (mean ~0.81, floor >= 0.44) so black obsidian,
    # ivory alloy, and burnished gold vertex colors all pop with luxury depth!
    c_satin = core.rgb(0.89, 0.88, 0.90)
    c_cloud = core.rgb(0.79, 0.79, 0.83)
    c_vein = core.rgb(0.98, 0.95, 0.89)
    c_gold = core.rgb(0.99, 0.91, 0.69)
    c_groove = core.rgb(0.46, 0.45, 0.48)

    albedo = core.mix_rgb(c_cloud, c_satin, 0.35 + 0.65 * marble_cloud)
    # Subtle per-cassette sheen variation
    cell_var = core.panel_rand(cell_id, seed=557, lo=0.95, hi=1.05)[..., None]
    albedo = albedo * cell_var
    # Fine luminous marble veins across satin lacquer panels
    albedo = core.mix_rgb(albedo, c_vein, marble_vein * 0.64 * (1.0 - gold_mask))
    # Subtle specular highlight on raised medallion facets & scallop crests
    albedo = albedo * (0.95 + 0.08 * medallion_inner[..., None] + 0.05 * scale_dome[..., None] * in_scale_zone[..., None])
    # Burnished champagne-gold trim inlays
    albedo = core.mix_rgb(albedo, c_gold, gold_mask * 0.88)
    # Crisp dark expansion grooves & AO crevice shading (kept >= 0.44!)
    albedo = core.mix_rgb(albedo, c_groove, outer_groove * 0.80)
    albedo = albedo * (0.79 + 0.21 * ao[..., None])
    albedo = core.clamp(albedo, 0.44, 0.99)

    # ORM: glossy satin stone/obsidian panels vs mirror-burnished gold inlays vs matte grooves
    rough_panel = 0.26 + 0.12 * (1.0 - marble_cloud) - 0.06 * marble_vein
    rough_gold = 0.14 + 0.07 * (1.0 - hammer_bump)
    roughness = core.lerp(rough_panel, rough_gold, gold_mask)
    roughness = core.lerp(roughness, 0.78, outer_groove)
    roughness = core.clamp(roughness, 0.14, 0.88)

    metal_panel = 0.20 + 0.12 * marble_cloud
    metal_gold = 0.90 + 0.05 * hammer_bump
    metalness = core.lerp(metal_panel, metal_gold, gold_mask)
    metalness = core.lerp(metalness, 0.08, outer_groove)
    metalness = core.clamp(metalness, 0.06, 0.95)

    hull_orm = core.pack_orm(ao, roughness, metalness)
    return core.to_rgb_u8(albedo), hull_normal, hull_orm


def _make_detail_normal() -> np.ndarray:
    """Delicate engraved filigree scrollwork, guilloche hatching & micro-bevel trim seams."""
    size = 512
    u, v = core.coords(size)

    # 1. Engine-turned guilloche watchmaker interference waves (100% periodic)
    w1 = np.sin(2.0 * math.pi * (u * 24.0 + 0.35 * np.sin(2.0 * math.pi * v * 8.0)))
    w2 = np.sin(2.0 * math.pi * (v * 24.0 + 0.35 * np.sin(2.0 * math.pi * u * 8.0)))
    guilloche = (w1 * w2) * 0.5 + 0.5

    # 2. Fine Art-Deco diamond filigree scrollwork sub-grid (4x4)
    fx = np.mod(u * 4.0, 1.0) - 0.5
    fy = np.mod(v * 4.0, 1.0) - 0.5
    d_dia = np.abs(fx) + np.abs(fy)
    filigree_1 = 1.0 - core.smoothstep(0.015, 0.036, np.abs(d_dia - 0.42))
    filigree_2 = 1.0 - core.smoothstep(0.012, 0.030, np.abs(d_dia - 0.24))
    # Delicate corner scroll arcs
    r_corner = np.sqrt((np.abs(fx) - 0.32) ** 2 + (np.abs(fy) - 0.32) ** 2)
    scroll = 1.0 - core.smoothstep(0.014, 0.032, np.abs(r_corner - 0.14))

    # 3. Micro-beveled metallic inlay seam grooves
    edge_d = np.minimum(np.minimum(np.mod(u * 4.0, 1.0), 1.0 - np.mod(u * 4.0, 1.0)),
                        np.minimum(np.mod(v * 4.0, 1.0), 1.0 - np.mod(v * 4.0, 1.0)))
    micro_seam = 1.0 - core.smoothstep(0.012, 0.030, edge_d)
    micro_bevel = core.smoothstep(0.025, 0.045, edge_d) * (1.0 - core.smoothstep(0.055, 0.080, edge_d))

    # 4. Subtle lacquer satin polish grain
    polish = core.directional_grain(size, freq_x=48, freq_y=8, octaves=2, seed=569)

    dh = (
        0.50
        + (guilloche - 0.5) * 0.16
        + (filigree_1 + filigree_2 * 0.85 + scroll * 0.75) * 0.18
        + micro_bevel * 0.14
        - micro_seam * 0.32
        + (polish - 0.5) * 0.06
    )
    return core.height_to_normal(core.clamp(dh, 0.0, 1.0), strength=3.0)


def _make_emissive() -> np.ndarray:
    """Ornate tall arched imperial palace gallery windows with gilded latticework & chandelier shimmer."""
    size = 512
    u, v = core.coords(size)

    # Tall arched palace gallery colonnade (8 cols x 3 tall arched tiers)
    lit_mask, room_tone, warmth, frame_mask = core.arched_windows(
        size,
        cols=8,
        rows=3,
        arch_style="round",
        mullion_x=0.20,
        mullion_y=0.14,
        lit_prob=0.90,
        lattice=True,
        seed=577,
    )

    # Add delicate imperial fanlight spokes in each arch head + warm chandelier crystal shimmer
    cols, rows = 8, 3
    fx = np.mod(u * cols, 1.0)
    fy = np.mod(v * rows, 1.0)
    lx = (fx - 0.5) / 0.40
    ly = (fy - 0.07) / 0.86

    # Glowing chandelier pendant cluster suspended in upper-mid gallery of each arch
    ch_d1 = np.sqrt((lx * 1.15) ** 2 + ((ly - 0.34) * 2.2) ** 2)
    ch_d2 = np.sqrt(((np.abs(lx) - 0.42) * 1.6) ** 2 + ((ly - 0.48) * 2.6) ** 2)
    chandelier = np.exp(-ch_d1 * ch_d1 * 4.5) * 0.55 + np.exp(-ch_d2 * ch_d2 * 6.0) * 0.25

    # Sparkling crystal bokeh inside interior ballroom
    sparkle = core.value_noise(size, (64, 48), seed=587)
    sparkle_hi = core.smoothstep(0.66, 0.95, sparkle) * 0.22

    # Warm ballroom drapery / interior depth gradient
    ballroom_depth = 0.72 + 0.28 * np.exp(-((ly - 0.42) * 1.7) ** 2) + chandelier + sparkle_hi

    # Palette kept luminous across all 3 RGB channels so BOTH GLOW_GOLD and GLOW_TURQ
    # vertex-colored meshes stay vivid and luxurious!
    c_champagne = core.rgb(1.00, 0.94, 0.80)
    c_warm_gold = core.rgb(1.00, 0.86, 0.62)
    c_aqua_gal = core.rgb(0.84, 0.97, 0.98)
    c_frame = core.rgb(0.11, 0.10, 0.09)
    c_gilt_edge = core.rgb(0.24, 0.20, 0.13)

    # Subtle golden gleam right on the inner bevel of the mullions
    frame_edge = core.clamp(core.periodic_blur(lit_mask, 2.0) * frame_mask * 2.4, 0.0, 1.0)
    frame_col = core.mix_rgb(c_frame, c_gilt_edge, frame_edge)

    pane_col = core.mix_rgb(c_aqua_gal, c_champagne, core.smoothstep(0.18, 0.65, warmth))
    pane_col = core.mix_rgb(pane_col, c_warm_gold, core.smoothstep(0.65, 0.95, warmth) * 0.75)
    pane_col = core.clamp(pane_col * (room_tone * ballroom_depth)[..., None], 0.0, 1.0)

    out = core.mix_rgb(frame_col, pane_col, lit_mask)
    return core.to_rgb_u8(core.clamp(out, 0.0, 1.0))


def _make_glaze() -> np.ndarray:
    """Diamond-coffered palace dome lattice with gleaming gold ribs & panoramic turquoise/champagne glass."""
    size = 512
    u, v = core.coords(size)

    # Diamond coffer lattice (8x8 diagonal grid) + vertical palace gallery columns (4x)
    d1 = np.abs(np.mod((u + v) * 8.0, 1.0) - 0.5) * 2.0  # 0 on rib center
    d2 = np.abs(np.mod((u - v) * 8.0, 1.0) - 0.5) * 2.0
    rib_d = np.minimum(d1, d2)

    rib_core = 1.0 - core.smoothstep(0.055, 0.095, rib_d)
    rib_highlight = 1.0 - core.smoothstep(0.012, 0.042, rib_d)
    rib_shadow = core.smoothstep(0.085, 0.115, rib_d) * (1.0 - core.smoothstep(0.125, 0.175, rib_d))

    # Major vertical imperial mullion piers (4 columns) + horizontal gallery transom (2 rows)
    vx = np.abs(np.mod(u * 4.0, 1.0) - 0.5) * 2.0
    vy = np.abs(np.mod(v * 2.0, 1.0) - 0.5) * 2.0
    pier = 1.0 - core.smoothstep(0.04, 0.07, np.minimum(vx, 1.0 - vx))
    transom = 1.0 - core.smoothstep(0.03, 0.055, np.minimum(vy, 1.0 - vy))
    major_rib = np.maximum(pier, transom)

    # Faceted diamond pane ID for crystal refraction / reflection variation
    id_a = np.floor(np.mod((u + v) * 8.0, 8.0)).astype(np.int32)
    id_b = np.floor(np.mod((u - v) * 8.0, 8.0)).astype(np.int32)
    pane_id = (id_a * 19 + id_b * 7 + 1).astype(np.int32)
    facet_tone = core.panel_rand(pane_id, seed=593, lo=0.68, hi=0.96)
    facet_warm = core.panel_rand(pane_id, seed=599, lo=0.0, hi=1.0)

    # Internal panoramic ballroom shimmer & subtle diagonal specular bevel inside each diamond
    local_grad = np.mod((u + v) * 8.0, 1.0) * 0.5 + np.mod((u - v) * 8.0, 1.0) * 0.5
    spec_glint = core.smoothstep(0.68, 0.94, local_grad) * 0.22
    interior_glow = 0.74 + 0.26 * core.fbm(size, base_freq=(8, 4), octaves=3, seed=607)

    c_glass_turq = core.rgb(0.66, 0.92, 0.94)
    c_glass_champ = core.rgb(0.96, 0.90, 0.74)
    c_glass_deep = core.rgb(0.32, 0.58, 0.64)
    c_rib_dark = core.rgb(0.16, 0.14, 0.12)
    c_rib_gold = core.rgb(0.76, 0.64, 0.36)

    glass = core.mix_rgb(c_glass_deep, c_glass_turq, facet_tone)
    glass = core.mix_rgb(glass, c_glass_champ, core.smoothstep(0.55, 0.92, facet_warm) * 0.52)
    glass = glass * interior_glow[..., None] + spec_glint[..., None]
    glass = glass * (1.0 - rib_shadow[..., None] * 0.42)

    rib_col = core.mix_rgb(c_rib_dark, c_rib_gold, rib_highlight * 0.85)
    major_col = core.mix_rgb(c_rib_dark, c_rib_gold, 0.45)

    out = core.mix_rgb(glass, rib_col, rib_core)
    out = core.mix_rgb(out, major_col, major_rib * 0.92)
    return core.to_rgb_u8(core.clamp(out, 0.0, 1.0))


def generate(out_dir: str | Path) -> Dict[str, Dict[str, float]]:
    """Generate and save all 6 seamless texture maps for the Gilded Chain."""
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
