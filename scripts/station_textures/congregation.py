"""Congregation of the Further Shore — 5-Armed Gothic Orbital Star-Cathedral textures.

Visual charter: docs/FactionExamples/09-congregation-further-shore-station.png
- hull: Carved Gothic silver-stone & midnight-basalt masonry blocks, deep
  pointed-arch blind tracery reliefs, vertical fluted buttress pilasters, carved
  stone bosses & deep dark mortar crevices with high-roughness stone vs
  weathered silver metallic inlays.
- detail_normal: Chiseled dressed-stone micro-grain, weathered masonry pitting,
  fine carved Gothic trefoil/rib reliefs.
- emissive: Authentic Gothic leaded stained-glass lancet windows — pointed arched
  mullions, trefoil/rose tracery circles, warm candlelit amber interiors with
  subtle deep-violet/gold/ruby leaded-glass jewel panes.
- glaze: Ornate Gothic stone tracery & leaded stained-glass canopy richly layered
  with dappled botanical cloister garden foliage depth.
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

    # 1. Dressed Gothic ashlar masonry courses with subtly hand-chipped edges
    wu, wv = core.warp_coords(size, freq=12, amp=0.0045, octaves=3, seed=901)
    brick_raw = core.brick_layout(
        size, cols=8, rows=16, stagger=0.5, mortar_px=5, bevel_px=4, seed=907
    )
    stone_h = core.sample_periodic(brick_raw["height"], wu, wv)
    mortar = core.sample_periodic(brick_raw["seam"], wu, wv)
    block_id = brick_raw["cell_id"]

    # 2. Monumental Gothic Pointed-Arch Blind Tracery Arcade (4 arches wide x 2 stories tall)
    a_cols, a_rows = 4, 2
    agx = u * a_cols
    agy = v * a_rows
    afx = (agx - np.floor(agx)).astype(np.float32)
    afy = (agy - np.floor(agy)).astype(np.float32)

    # Local coords inside each Gothic bay: lx in [-1, 1], ly in [0, 1] (0=top, 1=bottom)
    lx = (afx - 0.5) * 2.0
    ly = afy

    # Fluted vertical Gothic buttress pilasters framing every bay (at |lx| near 1.0)
    pilaster_edge = 1.0 - np.abs(lx)  # 0 at bay boundary
    pilaster_mask = 1.0 - core.smoothstep(0.11, 0.16, pilaster_edge)
    pilaster_flutes = (0.5 + 0.5 * np.cos(pilaster_edge * math.pi * 16.0)) * pilaster_mask

    # Horizontal Gothic string-course molding separating the two arcade tiers (at ly near 0/1)
    course_d = np.minimum(ly, 1.0 - ly)
    string_course = 1.0 - core.smoothstep(0.045, 0.075, course_d)
    course_bead = (0.5 + 0.5 * np.cos(course_d * math.pi * 24.0)) * string_course

    # Pointed Gothic blind-arch recess & stepped stone archivolt rib
    # Strictly contained inside ly in [0.12..0.90] so top/bottom tile boundaries stay 100% seamless!
    spring_y = 0.44
    ax_in = lx / 0.74
    dy_a = np.maximum(0.0, spring_y - ly) / 0.30
    d_l = np.sqrt((ax_in + 0.44) ** 2 + (dy_a * 1.15) ** 2) - 1.44
    d_r = np.sqrt((ax_in - 0.44) ** 2 + (dy_a * 1.15) ** 2) - 1.44
    arch_sdf = np.maximum(d_l, d_r)
    rect_sdf = np.maximum(np.abs(ax_in) - 1.0, np.maximum(ly - 0.89, 0.12 - ly))
    bay_sdf = np.where(ly < spring_y, np.maximum(arch_sdf, 0.12 - ly), rect_sdf)

    blind_recess = 1.0 - core.smoothstep(-0.04, 0.04, bay_sdf)
    archivolt_rib = (
        core.smoothstep(-0.075, -0.02, bay_sdf)
        * (1.0 - core.smoothstep(0.055, 0.115, bay_sdf))
    )
    # Central narrow Gothic mullion + TRUE 1:1 aspect-corrected circular trefoil rose medallion
    # (4x2 bays => cell height = 2 * cell width; lx spans [-1,1]=2*W_half, ly spans [0,1]=4*W_half!)
    inner_mul = (
        (1.0 - core.smoothstep(0.04, 0.085, np.abs(lx)))
        * blind_recess
        * core.smoothstep(0.40, 0.46, ly)
    )
    ty = (ly - 0.30) * 4.0
    boss_r = np.sqrt(lx * lx + ty * ty)
    trefoil_ang = np.arctan2(ty, lx)
    trefoil_mod = 0.38 + 0.085 * np.cos(trefoil_ang * 3.0 - math.pi * 0.5)
    trefoil_rib = (
        (1.0 - core.smoothstep(0.045, 0.095, np.abs(boss_r - trefoil_mod)))
        * blind_recess
    )
    sp_ty = (ly - 0.18) * 4.0
    spandrel_boss_r = np.sqrt((np.abs(lx) - 0.68) ** 2 + sp_ty * sp_ty)
    spandrel_boss = (1.0 - core.smoothstep(0.14, 0.22, spandrel_boss_r)) * (1.0 - blind_recess)

    # 3. Chiseled stone grain & weathered mineral pitting
    stone_fbm = core.fbm(size, base_freq=8, octaves=5, persistence=0.55, seed=919)
    chisel_grain = core.directional_grain(size, freq_x=18, freq_y=72, octaves=3, seed=929)
    pit_f1, _, _ = core.worley(size, cells=36, jitter=0.90, seed=937)
    pits = core.smoothstep(0.20, 0.04, pit_f1) * 0.35

    # Weathered silver liturgical inlay bands along string-course center, archivolt crest & bosses
    silver_band = 1.0 - core.smoothstep(0.012, 0.028, np.abs(course_d - 0.024))
    silver_arch = (
        core.smoothstep(-0.015, 0.01, bay_sdf)
        * (1.0 - core.smoothstep(0.025, 0.055, bay_sdf))
    )
    silver_mask = core.clamp(
        np.maximum.reduce([silver_band, silver_arch * 0.85, spandrel_boss * 0.90, trefoil_rib * 0.75]),
        0.0,
        1.0,
    )

    # Assemble sculpted cathedral heightmap
    h = stone_h * 0.56 + 0.18
    h -= blind_recess * 0.19
    h += archivolt_rib * 0.14 + inner_mul * 0.11 + trefoil_rib * 0.10
    h += pilaster_mask * 0.15 + pilaster_flutes * 0.065
    h += string_course * 0.12 + course_bead * 0.045
    h += spandrel_boss * 0.13
    h -= mortar * 0.24 * (1.0 - pilaster_mask * 0.7) * (1.0 - string_course * 0.7)
    h += (stone_fbm - 0.5) * 0.075 + (chisel_grain - 0.5) * 0.035 - pits * 0.045
    h = core.clamp(h, 0.0, 1.0)

    hull_normal = core.height_to_normal(h, strength=4.6)
    ao = core.height_to_ao(h, radii=(3, 10, 24), strength=1.22, floor=0.38)
    ao = core.clamp(ao * (1.0 - mortar * 0.32 * (1.0 - pilaster_mask * 0.6)), 0.38, 1.0)

    # Neutral-bright cathedral stone modulation (mean ~0.80, floor >= 0.43)
    # Harmonizes with midnight-blue basalt (#1F2F4E) AND weathered silver stone (#B4BAC0)
    block_tone = core.panel_rand(block_id, seed=941, lo=0.90, hi=1.06)
    block_cool = core.panel_rand(block_id, seed=947, lo=0.0, hi=1.0)
    c_stone_a = core.rgb(0.89, 0.90, 0.94)
    c_stone_b = core.rgb(0.82, 0.84, 0.88)
    c_silver = core.rgb(0.97, 0.98, 1.00)
    c_mortar = core.rgb(0.45, 0.46, 0.51)

    # Continuous molded pilasters & string-courses unify ashlar block tone seamlessly across tile edges
    molding_cont = core.clamp(np.maximum(pilaster_mask, string_course), 0.0, 1.0)
    block_tone = core.lerp(block_tone, 1.0, molding_cont)
    block_cool = core.lerp(block_cool, 0.5, molding_cont)

    albedo = core.mix_rgb(c_stone_b, c_stone_a, block_cool * 0.6 + stone_fbm * 0.4)
    albedo = albedo * block_tone[..., None]
    # Slight shadow inside recessed blind Gothic arch wells + crisp highlight on pilasters/ribs
    albedo = albedo * (1.0 - blind_recess[..., None] * 0.10 + (archivolt_rib + pilaster_mask * 0.5)[..., None] * 0.08)
    # Subtle weathered rain/soot patina streaks descending from arches & string-courses
    patina = core.streaks(size, count=55, length_px=150, width_px=6.0, seed=953, downward=True)
    albedo = albedo * (1.0 - patina[..., None] * 0.11)
    # Weathered silver liturgical inlays
    albedo = core.mix_rgb(albedo, c_silver, silver_mask * 0.82)
    # Deep dark mortar crevices
    albedo = core.mix_rgb(albedo, c_mortar, mortar * 0.78 * (1.0 - silver_mask))
    albedo = albedo * (0.78 + 0.22 * ao[..., None])
    albedo = core.clamp(albedo, 0.43, 0.99)

    # ORM: rough carved dressed-stone (0.64..0.88) vs weathered silver metallic inlays (0.24..0.36)
    rough_stone = 0.66 + 0.16 * (1.0 - stone_fbm) + 0.10 * pits + 0.06 * patina
    rough_silver = 0.24 + 0.12 * (1.0 - chisel_grain)
    roughness = core.lerp(rough_stone, rough_silver, silver_mask)
    roughness = core.lerp(roughness, 0.92, mortar * (1.0 - silver_mask))
    roughness = core.clamp(roughness, 0.20, 0.94)

    metal_stone = 0.07 + 0.07 * stone_fbm
    metal_silver = 0.78 + 0.12 * chisel_grain
    metalness = core.lerp(metal_stone, metal_silver, silver_mask)
    metalness = core.lerp(metalness, 0.05, mortar)
    metalness = core.clamp(metalness, 0.05, 0.92)

    hull_orm = core.pack_orm(ao, roughness, metalness)
    return core.to_rgb_u8(albedo), hull_normal, hull_orm


def _make_detail_normal() -> np.ndarray:
    """Chiseled dressed-stone micro-grain, weathered masonry pitting & fine Gothic rib reliefs."""
    size = 512
    u, v = core.coords(size)

    # 1. Mason's diagonal/vertical chisel marks + stone crystalline roughness
    chisel_a = core.directional_grain(size, freq_x=24, freq_y=96, octaves=3, seed=967)
    chisel_b = core.fbm(size, base_freq=24, octaves=4, persistence=0.58, seed=971)

    # 2. Weathered masonry micro-pitting
    f1, f2m1, _ = core.worley(size, cells=32, jitter=0.92, seed=977)
    pits = core.smoothstep(0.24, 0.05, f1) * 0.22
    micro_cracks = core.smoothstep(0.06, 0.01, f2m1) * 0.16

    # 3. Fine carved Gothic trefoil & pointed-rib relief ornament band (4x4 periodic)
    fx = (np.mod(u * 4.0, 1.0) - 0.5) * 2.0
    fy = (np.mod(v * 4.0, 1.0) - 0.5) * 2.0
    r = np.sqrt(fx * fx + fy * fy)
    ang = np.arctan2(fy, fx)
    quatrefoil = 0.56 + 0.12 * np.cos(ang * 4.0)
    carved_rib = 1.0 - core.smoothstep(0.03, 0.07, np.abs(r - quatrefoil))
    v_rib = 1.0 - core.smoothstep(0.025, 0.055, np.abs(np.abs(fx) - 0.92))

    dh = (
        0.52
        + (chisel_a - 0.5) * 0.18
        + (chisel_b - 0.5) * 0.16
        + (carved_rib * 0.16 + v_rib * 0.14)
        - pits
        - micro_cracks
    )
    return core.height_to_normal(core.clamp(dh, 0.0, 1.0), strength=3.4)


def _make_emissive() -> np.ndarray:
    """Authentic Gothic leaded stained-glass lancet windows with TRUE circular rose tracery."""
    size = 512
    u, v = core.coords(size)
    gen = core.rng(983)

    # 6 tall Gothic lancet bays x 2 stories (exact 1:1 circular rose aspect correction!)
    cx, cy = 6, 2
    gx = u * cx
    gy = v * cy
    ix = np.floor(gx).astype(np.int32) % cx
    iy = np.floor(gy).astype(np.int32) % cy
    fx = (gx - np.floor(gx)).astype(np.float32)
    fy = (gy - np.floor(gy)).astype(np.float32)

    # Opening occupies 84% width x 88% height inside each 1:3 tall cell
    lx = (fx - 0.5) / 0.42
    ly = (fy - 0.06) / 0.88
    # Exact pixel aspect: half-width in uv is 0.42/6 = 0.070; full height in uv is 0.88/2 = 0.440
    # So 1 unit of ly equals 0.440 / 0.070 = 6.286 units of lx!
    y_to_x = (0.88 / cy) / (0.42 / cx)

    # Pointed Gothic lancet outer arch
    spring_y = 0.30
    dy_a = np.maximum(0.0, spring_y - ly) / spring_y
    d_l = np.sqrt((lx + 0.42) ** 2 + (dy_a * 1.15) ** 2) - 1.42
    d_r = np.sqrt((lx - 0.42) ** 2 + (dy_a * 1.15) ** 2) - 1.42
    arch_sdf = np.maximum(d_l, d_r)
    rect_sdf = np.maximum(np.abs(lx) - 1.0, np.maximum(-ly, ly - 1.0))
    outer_sdf = np.where(ly < spring_y, np.maximum(arch_sdf, -ly), rect_sdf)
    opening = 1.0 - core.smoothstep(-0.04, 0.04, outer_sdf)

    # TRUE 1:1 circular Gothic rose medallion in the tympanum + 8-spoke wheel tracery!
    ry_circ = (ly - 0.24) * y_to_x
    rose_r = np.sqrt(lx * lx + ry_circ * ry_circ)
    rose_ring = 1.0 - core.smoothstep(0.06, 0.14, np.abs(rose_r - 0.62))
    rose_mask = (1.0 - core.smoothstep(0.56, 0.62, rose_r)) * opening
    rose_ang = np.arctan2(ry_circ, lx)
    spokes = (1.0 - core.smoothstep(0.08, 0.18, np.abs(np.sin(rose_ang * 4.0)))) * rose_mask
    rose_hub = (1.0 - core.smoothstep(0.14, 0.22, rose_r)) * rose_mask

    # Central stone mullion below rose + twin pointed sub-arch cusps + horizontal iron transoms
    center_mul = (1.0 - core.smoothstep(0.05, 0.11, np.abs(lx))) * core.smoothstep(0.32, 0.36, ly)
    sub_lx = (np.abs(lx) - 0.50) / 0.46
    sub_dy = np.maximum(0.0, 0.42 - ly) / 0.10
    sub_arch = np.sqrt(sub_lx * sub_lx + sub_dy * sub_dy) - 0.96
    sub_rib = (
        (1.0 - core.smoothstep(0.06, 0.14, np.abs(sub_arch)))
        * core.smoothstep(0.30, 0.34, ly)
        * (1.0 - core.smoothstep(0.41, 0.45, ly))
    )
    transoms = (
        (1.0 - core.smoothstep(0.02, 0.045, np.abs(np.mod(ly * 5.0, 1.0) - 0.5) * 2.0))
        * core.smoothstep(0.34, 0.38, ly)
    )
    # Fine leaded diamond quarry cames
    q1 = 1.0 - core.smoothstep(0.035, 0.075, np.abs(np.mod((lx * 2.0 + ly * 11.0), 1.0) - 0.5) * 2.0)
    q2 = 1.0 - core.smoothstep(0.035, 0.075, np.abs(np.mod((lx * 2.0 - ly * 11.0), 1.0) - 0.5) * 2.0)
    lead_came = np.maximum(q1, q2) * 0.58 * (1.0 - rose_mask * 0.7)

    tracery = np.maximum.reduce([rose_ring, spokes * 0.85, rose_hub * 0.5, center_mul, sub_rib * 0.85, transoms * 0.65, lead_came])
    glass = core.clamp(opening * (1.0 - tracery * 0.88), 0.0, 1.0)

    # Rich jewel-toned stained glass kept luminous across RGB so amber AND violet VCs sparkle!
    pane_x = np.floor((lx + 1.0) * 3.0).astype(np.int32)
    pane_y = np.floor(ly * 10.0).astype(np.int32)
    pane_id = (iy * 97 + ix * 31 + pane_y * 13 + pane_x * 7).astype(np.int32)
    jewel_r = core.panel_rand(pane_id, seed=997)
    cell_lum = (0.82 + 0.18 * gen.random((cy, cx))).astype(np.float32)[iy, ix]

    c_amber = core.rgb(1.00, 0.86, 0.54)
    c_ivory = core.rgb(1.00, 0.96, 0.84)
    c_violet = core.rgb(0.80, 0.64, 0.98)
    c_rose_red = core.rgb(0.98, 0.62, 0.68)
    c_aqua = core.rgb(0.72, 0.92, 1.00)

    col = core.mix_rgb(c_amber, c_ivory, core.smoothstep(0.20, 0.78, jewel_r))
    col = core.mix_rgb(col, c_violet, core.smoothstep(0.72, 0.82, jewel_r) * 0.70)
    col = core.mix_rgb(col, c_rose_red, core.smoothstep(0.86, 0.94, jewel_r) * 0.62)
    rose_col = core.mix_rgb(c_ivory, c_aqua, core.smoothstep(0.18, 0.54, rose_r))
    col = core.mix_rgb(col, rose_col, rose_mask * 0.75)

    # Warm flickering candle radiance + glass texture
    candle_glow = 0.84 + 0.28 * np.exp(-((lx * 0.65) ** 2 + ((ly - 0.56) * 1.6) ** 2))
    glass_tex = 0.92 + 0.14 * core.fbm(size, base_freq=24, octaves=3, seed=991)
    lit_rgb = core.clamp(col * (cell_lum * candle_glow * glass_tex)[..., None], 0.0, 1.0)

    c_stone_frame = core.rgb(0.09, 0.09, 0.12)
    out = core.mix_rgb(c_stone_frame, lit_rgb, glass)
    return core.to_rgb_u8(core.clamp(out, 0.0, 1.0))


def _make_glaze() -> np.ndarray:
    """Ornate Gothic stone tracery & leaded stained-glass canopy + dappled cloister botanical depth."""
    size = 512
    u, v = core.coords(size)

    # Gothic tracery grid (6x4 pointed arched bays)
    cx, cy = 6, 4
    fx = np.mod(u * cx, 1.0)
    fy = np.mod(v * cy, 1.0)
    lx = (fx - 0.5) / 0.43
    ly = (fy - 0.05) / 0.90

    spring_y = 0.38
    dy_a = np.maximum(0.0, spring_y - ly) / spring_y
    d_l = np.sqrt((lx + 0.42) ** 2 + (dy_a * 1.12) ** 2) - 1.42
    d_r = np.sqrt((lx - 0.42) ** 2 + (dy_a * 1.12) ** 2) - 1.42
    arch_sdf = np.maximum(d_l, d_r)
    rect_sdf = np.maximum(np.abs(lx) - 1.0, np.maximum(-ly, ly - 1.0))
    sdf = np.where(ly < spring_y, np.maximum(arch_sdf, -ly), rect_sdf)
    opening = 1.0 - core.smoothstep(-0.04, 0.04, sdf)

    # TRUE 1:1 circular rose oculus ring + vertical mullion + fine diamond leaded cames
    y_to_x_gz = (0.90 / cy) / (0.43 / cx)
    rose_r = np.sqrt(lx * lx + ((ly - 0.25) * y_to_x_gz) ** 2)
    rose_ring = 1.0 - core.smoothstep(0.06, 0.13, np.abs(rose_r - 0.52))
    v_mul = (1.0 - core.smoothstep(0.04, 0.08, np.abs(lx))) * core.smoothstep(0.38, 0.44, ly)
    q1 = 1.0 - core.smoothstep(0.035, 0.075, np.abs(np.mod((lx * 2.0 + ly * 6.0), 1.0) - 0.5) * 2.0)
    q2 = 1.0 - core.smoothstep(0.035, 0.075, np.abs(np.mod((lx * 2.0 - ly * 6.0), 1.0) - 0.5) * 2.0)
    cames = np.maximum(q1, q2) * 0.56

    tracery = np.maximum.reduce([1.0 - opening, rose_ring * 0.9, v_mul * 0.85, cames])
    glass = core.clamp(1.0 - tracery * 0.86, 0.0, 1.0)

    # Dappled botanical garden canopy + leaded stained-glass depth inside panes
    # High balanced RGB so it reads lush emerald on GARDEN_GZ terraces, amber leaded glass on
    # AMBER_GZ nave windows, and luminous violet crystal on WAKE_GLAZE spires!
    leaf_f1, leaf_edge, leaf_id = core.worley(size, cells=20, jitter=0.88, seed=997)
    dapple = core.fbm(size, base_freq=10, octaves=4, seed=1009)
    foliage_cluster = core.smoothstep(0.62, 0.14, leaf_f1) * (0.65 + 0.35 * dapple)
    jewel_var = core.panel_rand(leaf_id, seed=1013, lo=0.0, hi=1.0)

    c_deep = core.rgb(0.46, 0.56, 0.52)
    c_mid = core.rgb(0.76, 0.84, 0.78)
    c_sun = core.rgb(0.96, 0.94, 0.82)
    c_violet = core.rgb(0.82, 0.78, 0.96)

    pane = core.mix_rgb(c_deep, c_mid, foliage_cluster)
    pane = core.mix_rgb(pane, c_sun, core.smoothstep(0.55, 0.90, dapple) * 0.55)
    pane = core.mix_rgb(pane, c_violet, core.smoothstep(0.70, 0.95, jewel_var) * 0.30)

    # Carved weathered-silver Gothic stone tracery framing
    stone_tex = 0.82 + 0.28 * core.fbm(size, base_freq=16, octaves=3, seed=1019)
    c_tracery = core.rgb(0.20, 0.22, 0.26) * stone_tex[..., None]
    out = core.mix_rgb(c_tracery, pane, glass)
    return core.to_rgb_u8(core.clamp(out, 0.0, 1.0))


def generate(out_dir: str | Path) -> Dict[str, Dict[str, float]]:
    """Generate and save all 6 seamless texture maps for the Congregation."""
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
