"""Hollow Reach / Hush / Verge — Shattered Diagonal Leviathan Megaship Spine textures.

Aesthetic harmony: scripts/station_builders/hollow.py & scripts/ship_skins/hollow.py
- hull: Ancient battered deep-rim dark-iron leviathan armor — heavily pitted by
  micrometeorites (true bowled craters with raised impact rims!), torn/corroded
  deck-plate seams, exposed underlying conduit ribbing beneath sheared panels,
  heavy void-frost & dark oxidation streaking, stark weathered melancholy mood.
- detail_normal: Dense micrometeorite impact micro-craters, corroded iron
  pitting, frayed riveted plate edges & brittle stress cracks.
- emissive: Sparse, haunting, mostly-shuttered dead ship decks punctuated by
  lonely hooded keeper-lantern slits & dim warm-amber / pale-lavender watch-room
  consoles (balanced lit coverage ~0.38-0.50 so beacons/windows read clearly at
  range while looking deeply atmospheric up close).
- glaze: Shrouded dark dusk-violet louvered vigil blinds with frost-etched
  hairline fractures across heavy dark-iron panes.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict

import numpy as np

from . import core


def _crater_field(
    size: int,
    cells: int,
    coverage: float,
    radius_scale: float,
    seed: int,
) -> tuple[np.ndarray, np.ndarray]:
    """Periodic micrometeorite impact crater height delta `(bowl, rim)` in `[0, 1]`."""
    f1, _, cid = core.worley(size, cells=cells, jitter=0.92, seed=seed)
    active = (core.panel_rand(cid, seed=seed + 17) < float(coverage)).astype(np.float32)
    rad = core.panel_rand(cid, seed=seed + 31, lo=0.14, hi=0.34) * float(radius_scale)
    rn = f1 / np.maximum(rad, 0.04)  # 0 at impact center, 1 at crater rim

    # Concave hemispherical impact bowl inside rn < 1
    bowl = np.sqrt(np.maximum(0.0, 1.0 - np.minimum(rn, 1.0) ** 2)) * active
    # Raised shocked ejecta rim peaking around rn ~ 1.05
    rim = np.exp(-((rn - 1.05) / 0.24) ** 2) * active
    return bowl.astype(np.float32), rim.astype(np.float32)


def _make_hull() -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    size = 1024
    u, v = core.coords(size)

    # 1. Heavy ancient leviathan deck-plate layout with frayed/corroded seams
    pl = core.panel_layout(
        size, cols=4, rows=4, bevel_px=6, groove_px=5, sub_prob=0.65, max_depth=2, seed=1103
    )
    pid = pl["panel_id"]
    # Warp seams slightly with fine noise to feel torn/corroded instead of factory-fresh
    wu, wv = core.warp_coords(size, freq=18, amp=0.0045, octaves=3, seed=1109)
    plate_h = core.sample_periodic(pl["height"], wu, wv)
    seam = core.sample_periodic(pl["seam"], wu, wv)
    edge = core.sample_periodic(pl["edge"], wu, wv)
    center_m = core.sample_periodic(pl["center_mask"], wu, wv)

    # 2. Exposed underlying conduit ribbing beneath torn/stripped armor pockets (~24% of plates)
    torn_sel = (core.panel_rand(pid, seed=1117) < 0.24).astype(np.float32)
    tear_noise = core.fbm(size, base_freq=10, octaves=4, seed=1123)
    # Jagged torn hole inside selected armor plates
    torn_pocket = core.clamp(
        torn_sel * center_m * core.smoothstep(0.32, 0.44, tear_noise),
        0.0,
        1.0,
    )
    torn_lip = (
        torn_sel
        * center_m
        * core.smoothstep(0.24, 0.34, tear_noise)
        * (1.0 - core.smoothstep(0.40, 0.50, tear_noise))
    )

    # Parallel dark-iron structural conduit pipes & cross-strakes recessed under torn plates
    conduit_ribs = core.corrugation(size, freq=28, vertical=False, sharpness=2.2)
    cross_girder = 1.0 - core.smoothstep(0.08, 0.16, np.abs(np.mod(u * 12.0, 1.0) - 0.5) * 2.0)
    under_hull_h = 0.20 + conduit_ribs * 0.24 + cross_girder * 0.14

    # 3. Heavy multi-scale micrometeorite impact craters (large scars + medium pits + peppering)
    bowl_lg, rim_lg = _crater_field(size, cells=10, coverage=0.48, radius_scale=0.95, seed=1129)
    bowl_md, rim_md = _crater_field(size, cells=22, coverage=0.62, radius_scale=0.88, seed=1151)
    bowl_sm, rim_sm = _crater_field(size, cells=44, coverage=0.72, radius_scale=0.82, seed=1163)

    crater_bowl = core.clamp(bowl_lg * 0.72 + bowl_md * 0.50 + bowl_sm * 0.34, 0.0, 1.0)
    crater_rim = core.clamp(rim_lg * 0.65 + rim_md * 0.45 + rim_sm * 0.30, 0.0, 1.0)
    # Suppress craters inside deep torn pockets
    crater_bowl *= (1.0 - torn_pocket * 0.85)
    crater_rim *= (1.0 - torn_pocket * 0.85)

    # 4. Battered rivets along intact plate perimeters + corroded pitting & stress cracks
    h = core.lerp(plate_h * 0.86, under_hull_h, torn_pocket)
    h = core.add_rivets_along_seams(h, edge * (1.0 - torn_pocket), spacing=24, radius=2.4, bump=0.14)
    h += torn_lip * 0.075
    h += crater_rim * 0.13 - crater_bowl * 0.22

    # Corroded iron surface scale + brittle hairline thermal cracks
    iron_corr = core.fbm(size, base_freq=12, octaves=5, persistence=0.58, seed=1171)
    _, crack_e, _ = core.worley(size, cells=14, jitter=0.95, seed=1181)
    cracks = core.smoothstep(0.032, 0.006, crack_e) * (1.0 - torn_pocket) * core.smoothstep(0.42, 0.68, iron_corr)
    h += (iron_corr - 0.5) * 0.07 - cracks * 0.14
    h = core.clamp(h, 0.0, 1.0)

    hull_normal = core.height_to_normal(h, strength=4.7)
    ao = core.height_to_ao(h, radii=(3, 10, 24), strength=1.25, floor=0.38)
    ao = core.clamp(ao * (1.0 - seam * 0.34 - torn_pocket * 0.24), 0.38, 1.0)

    # 5. Heavy void-frost rime & dark oxidation streaking
    frost_noise = core.fbm(size, base_freq=7, octaves=5, persistence=0.56, seed=1187)
    frost_sparkle = core.value_noise(size, 64, seed=1193)
    # Frost accumulates in cold pitted craters, upper edges & rime patches
    void_frost = core.clamp(
        core.smoothstep(0.54, 0.82, frost_noise) * 0.72
        + crater_bowl * 0.45 * core.smoothstep(0.38, 0.72, frost_noise)
        + edge * 0.32 * core.smoothstep(0.46, 0.78, frost_noise),
        0.0,
        1.0,
    )
    ox_streaks = core.streaks(size, count=75, length_px=190, width_px=6.5, seed=1201, downward=True)
    ox_patches = core.smoothstep(0.52, 0.84, core.fbm(size, base_freq=9, octaves=4, seed=1213))

    # Neutral-bright weathered modulation (mean ~0.78, floor >= 0.42) so dark charcoal-violet
    # (#352E3E / #4B4157) & dusk-mauve (#7C6C8E) hulls stay legible and richly scarred!
    plate_tone = core.panel_rand(pid, seed=1217, lo=0.92, hi=1.06)[..., None]
    c_iron_mid = core.rgb(0.88, 0.87, 0.92)
    c_iron_dark = core.rgb(0.75, 0.74, 0.80)
    c_ox_stain = core.rgb(0.84, 0.73, 0.71)     # Muted cold rust/oxidation
    c_frost = core.rgb(0.95, 0.96, 1.00)        # Pale crystalline deep-rim void-frost
    c_bare_edge = core.rgb(0.95, 0.95, 0.98)    # Sheared bare metal on crater rims & torn lips
    c_under = core.rgb(0.62, 0.61, 0.68)
    c_seam = core.rgb(0.44, 0.43, 0.48)

    albedo = core.mix_rgb(c_iron_dark, c_iron_mid, iron_corr) * plate_tone
    # Recessed exposed conduit ribs under torn armor
    under_col = c_under * (0.78 + 0.34 * conduit_ribs[..., None] + 0.22 * cross_girder[..., None])
    albedo = core.mix_rgb(albedo, under_col, torn_pocket * 0.84)
    # Dark oxidation patches & downward iron-weep streaks
    albedo = core.mix_rgb(albedo, c_ox_stain, ox_patches * 0.42 * (1.0 - torn_pocket))
    albedo = albedo * (1.0 - ox_streaks[..., None] * 0.16 - crater_bowl[..., None] * 0.14 - cracks[..., None] * 0.22)
    # Gleaming sheared metal glint on crater rims & torn armor lips
    sheared = core.clamp(crater_rim * 0.70 + torn_lip * 0.85, 0.0, 1.0)
    albedo = core.mix_rgb(albedo, c_bare_edge, sheared * 0.55)
    # Pale crystalline void-frost rime
    albedo = core.mix_rgb(albedo, c_frost, void_frost * (0.58 + 0.25 * frost_sparkle))
    # Torn corroded plate seams
    albedo = core.mix_rgb(albedo, c_seam, seam * 0.78)
    albedo = albedo * (0.80 + 0.20 * ao[..., None])
    albedo = core.clamp(albedo, 0.42, 0.99)

    # ORM: rough corroded/oxidized iron vs glittering cold void-frost vs sheared bare metal
    rough_iron = 0.62 + 0.20 * (1.0 - iron_corr) + 0.12 * ox_patches + 0.08 * ox_streaks
    roughness = core.lerp(rough_iron, 0.36, sheared * 0.75)
    roughness = core.lerp(roughness, 0.32 + 0.14 * (1.0 - frost_sparkle), void_frost * 0.78)
    roughness = core.lerp(roughness, 0.88, seam)
    roughness = core.clamp(roughness, 0.24, 0.94)

    metal_iron = 0.58 + 0.16 * iron_corr - 0.30 * ox_patches - 0.14 * ox_streaks
    metalness = core.lerp(metal_iron, 0.88, sheared * 0.80)
    metalness = core.lerp(metalness, 0.80, torn_pocket * conduit_ribs * 0.70)
    metalness = core.lerp(metalness, 0.10, void_frost * 0.82)
    metalness = core.lerp(metalness, 0.08, seam)
    metalness = core.clamp(metalness, 0.06, 0.92)

    hull_orm = core.pack_orm(ao, roughness, metalness)
    return core.to_rgb_u8(albedo), hull_normal, hull_orm


def _make_detail_normal() -> np.ndarray:
    """Dense micrometeorite micro-craters, corroded iron pitting, frayed rivets & stress cracks."""
    size = 512

    # 1. Dense multi-scale micrometeorite micro-craters
    b1, r1 = _crater_field(size, cells=16, coverage=0.65, radius_scale=0.92, seed=1223)
    b2, r2 = _crater_field(size, cells=34, coverage=0.78, radius_scale=0.85, seed=1229)

    # 2. Corroded iron micro-pitting & rough forged grain
    pit_f1, crack_e, _ = core.worley(size, cells=28, jitter=0.94, seed=1231)
    corr_pits = core.smoothstep(0.24, 0.04, pit_f1) * 0.18
    brittle_cracks = core.smoothstep(0.055, 0.008, crack_e) * 0.22
    rough_grain = core.fbm(size, base_freq=24, octaves=4, persistence=0.62, seed=1237)

    # 3. Frayed riveted micro-plate seams (4x4 sub-plates)
    sub_pl = core.panel_layout(size, cols=4, rows=4, bevel_px=3, groove_px=2, sub_prob=0.45, max_depth=1, seed=1249)
    riv_h = core.add_rivets_along_seams(sub_pl["height"] * 0.35, sub_pl["edge"], spacing=16, radius=2.0, bump=0.16)

    dh = (
        0.52
        + (riv_h - 0.25) * 0.55
        + (r1 * 0.16 + r2 * 0.12)
        - (b1 * 0.24 + b2 * 0.18)
        - corr_pits
        - brittle_cracks
        + (rough_grain - 0.5) * 0.14
    )
    return core.height_to_normal(core.clamp(dh, 0.0, 1.0), strength=3.6)


def _make_emissive() -> np.ndarray:
    """Mostly-shuttered dead ship decks with lonely hooded keeper-lantern slits & watch consoles.

    Balanced mean luma (~0.40..0.47) so keeper lanterns and docking beacons read cleanly at
    range while retaining stark, haunting, mostly-shuttered atmosphere up close!
    """
    size = 512
    u, v = core.coords(size)

    # 8 cols x 8 decks of heavy armored leviathan watch-bays
    cx, cy = 8, 8
    gx = u * cx
    gy = v * cy
    ix = np.floor(gx).astype(np.int32) % cx
    iy = np.floor(gy).astype(np.int32) % cy
    fx = (gx - np.floor(gx)).astype(np.float32)
    fy = (gy - np.floor(gy)).astype(np.float32)
    cid = (iy * cx + ix + 1).astype(np.int32)

    # Bay state (calibrated mean luma ~0.41..0.46 so beacons/windows read clearly at distance
    # while still feeling stark, haunting, and shuttered up close!):
    # ~52% active hooded keeper-lantern slit (bright glow under iron hood + warm sill spill)
    # ~34% dimly glowing louvered watch-room console behind heavy iron slats
    # ~14% dead shuttered bulkhead with faint stray glow slit
    r_state = core.panel_rand(cid, seed=1259)
    is_lantern = (r_state < 0.52).astype(np.float32)
    is_console = ((r_state >= 0.52) & (r_state < 0.86)).astype(np.float32)
    is_lavender = (core.panel_rand(cid, seed=1277) < 0.38).astype(np.float32)
    bay_lum = core.panel_rand(cid, seed=1279, lo=0.86, hi=1.00)

    # 1. Hooded keeper-lantern horizontal slit (luminous slot tucked under upper iron hood)
    slit_x = core.smoothstep(0.05, 0.11, fx) * (1.0 - core.smoothstep(0.89, 0.95, fx))
    slit_y = core.smoothstep(0.20, 0.28, fy) * (1.0 - core.smoothstep(0.72, 0.80, fy))
    # Heavy vertical center stanchion bar dividing double-wide keeper slits
    stanchion = 1.0 - (1.0 - core.smoothstep(0.025, 0.055, np.abs(fx - 0.50))) * 0.72
    lantern_core = slit_x * slit_y * stanchion

    # Hooded downward lantern glow cast onto the iron sill below the slit (fy in 0.62..0.98)
    sill_spill = (
        slit_x
        * core.smoothstep(0.56, 0.72, fy)
        * (1.0 - core.smoothstep(0.78, 0.98, fy))
        * 0.78
    )

    # 2. Louvered watch-room console bays (bright horizontal louver cracks + scanline glow)
    bay_open_x = core.smoothstep(0.06, 0.12, fx) * (1.0 - core.smoothstep(0.88, 0.94, fx))
    bay_open_y = core.smoothstep(0.12, 0.18, fy) * (1.0 - core.smoothstep(0.84, 0.90, fy))
    louver_slits = 1.0 - core.smoothstep(0.46, 0.68, np.abs(np.mod(fy * 6.0, 1.0) - 0.5) * 2.0)
    console_glow = bay_open_x * bay_open_y * (0.46 + 0.54 * louver_slits) * 0.95

    # 3. Dead shuttered bulkheads: dark corrugated blast shutters with faint stray glow seam
    dead_slit = bay_open_x * (1.0 - core.smoothstep(0.03, 0.08, np.abs(fy - 0.70))) * 0.48

    # Combine total illumination mask + atmospheric lantern halo on surrounding iron hoods
    lit = core.clamp(
        np.maximum(lantern_core, sill_spill) * is_lantern
        + console_glow * is_console
        + dead_slit * (1.0 - is_lantern - is_console),
        0.0,
        1.0,
    )
    halo = core.periodic_blur(lit, 8.0) * 0.65

    # Palette: lonely warm-amber keeper lanterns + pale ghost-lavender watch consoles
    # Kept bright across RGB so both AMBER_KPR and LAV_KPR vertex colors remain expressive!
    c_iron_shut = core.rgb(0.08, 0.08, 0.11)
    c_iron_rib = core.rgb(0.13, 0.12, 0.16)
    c_amber = core.rgb(1.00, 0.86, 0.62)
    c_amber_hi = core.rgb(1.00, 0.95, 0.82)
    c_lavender = core.rgb(0.86, 0.80, 1.00)
    c_lav_hi = core.rgb(0.95, 0.92, 1.00)

    # Faint corrugated dark blast shutter ribs on the unlit iron wall
    shutter_tex = 0.5 + 0.5 * np.sin(v * (2.0 * math.pi * 64.0))
    wall_col = core.mix_rgb(c_iron_shut, c_iron_rib, shutter_tex * 0.55)

    warm_col = core.mix_rgb(c_amber, c_amber_hi, core.smoothstep(0.55, 0.95, lantern_core))
    cool_col = core.mix_rgb(c_lavender, c_lav_hi, core.smoothstep(0.55, 0.95, lantern_core))
    lamp_col = core.mix_rgb(warm_col, cool_col, is_lavender) * bay_lum[..., None]

    # Add soft lantern haze on surrounding iron hoods + crisp glowing slits
    out = core.mix_rgb(wall_col, lamp_col * 0.65, core.clamp(halo, 0.0, 0.65))
    out = core.mix_rgb(out, lamp_col, lit)
    return core.to_rgb_u8(core.clamp(out, 0.0, 1.0))


def _make_glaze() -> np.ndarray:
    """Shrouded dark dusk-violet louvered vigil blinds with frost-etched hairline fractures."""
    size = 512
    u, v = core.coords(size)

    # Heavy bolted dark-iron vigil window frames (4 cols x 4 rows)
    cx, cy = 4, 4
    fx = np.mod(u * cx, 1.0)
    fy = np.mod(v * cy, 1.0)
    dx = np.minimum(fx, 1.0 - fx)
    dy = np.minimum(fy, 1.0 - fy)
    frame_d = np.minimum(dx, dy)

    iron_frame = 1.0 - core.smoothstep(0.055, 0.085, frame_d)
    inner_bevel = core.smoothstep(0.070, 0.095, frame_d) * (1.0 - core.smoothstep(0.105, 0.135, frame_d))
    pane_mask = 1.0 - iron_frame

    # Shrouded angled horizontal vigil louver blinds behind the dark frost-cracked glass
    louvers = core.louver_pattern(size, pitch_px=12, vertical=False)
    # Subtle interior vigil-room glow filtering between angled blind slats
    slat_gap = core.smoothstep(0.72, 0.96, louvers)

    # Frost-etched hairline fractures across the dark-iron panes (sharp Voronoi stress cracks)
    wu, wv = core.warp_coords(size, freq=8, amp=0.024, octaves=2, seed=1283)
    _, crack_e1, _ = core.worley(size, cells=7, jitter=0.92, seed=1289)
    _, crack_e2, _ = core.worley(size, cells=16, jitter=0.90, seed=1291)
    c1 = core.sample_periodic(crack_e1, wu, wv)
    c2 = core.sample_periodic(crack_e2, wu, wv)
    fracture_main = 1.0 - core.smoothstep(0.004, 0.022, c1)
    fracture_fine = (1.0 - core.smoothstep(0.003, 0.016, c2)) * 0.65
    fractures = core.clamp(np.maximum(fracture_main, fracture_fine) * pane_mask, 0.0, 1.0)

    # Crystalline void-frost feathering inward from the cold iron window corners
    frost_n = core.fbm(size, base_freq=12, octaves=4, seed=1297)
    corner_cold = 1.0 - core.smoothstep(0.06, 0.30, frame_d)
    frost_rime = core.clamp(
        corner_cold * core.smoothstep(0.32, 0.72, frost_n) * 0.85
        + core.periodic_blur(fractures, 2.2) * 0.55,
        0.0,
        1.0,
    ) * pane_mask

    # Deep dusk-violet shrouded glass palette (lifted enough to read cleanly over dark GLAZE_DUSK!)
    c_glass_dark = core.rgb(0.34, 0.30, 0.46)
    c_glass_louver = core.rgb(0.60, 0.55, 0.76)
    c_slat_glint = core.rgb(0.86, 0.80, 0.96)
    c_frost_crack = core.rgb(0.95, 0.96, 1.00)
    c_frame = core.rgb(0.13, 0.12, 0.17)
    c_bevel = core.rgb(0.36, 0.34, 0.44)

    # Subtle grime across panes
    pane_grime = 0.82 + 0.26 * core.fbm(size, base_freq=8, octaves=3, seed=1301)
    glass = core.mix_rgb(c_glass_dark, c_glass_louver, louvers * 0.78) * pane_grime[..., None]
    glass = core.mix_rgb(glass, c_slat_glint, slat_gap * 0.48)
    glass = core.mix_rgb(glass, c_frost_crack, frost_rime * 0.52)
    glass = core.mix_rgb(glass, c_frost_crack, fractures * 0.90)

    out = core.mix_rgb(glass, c_bevel, inner_bevel * 0.82)
    out = core.mix_rgb(out, c_frame, iron_frame * 0.96)
    return core.to_rgb_u8(core.clamp(out, 0.0, 1.0))


def generate(out_dir: str | Path) -> Dict[str, Dict[str, float]]:
    """Generate and save all 6 seamless texture maps for Hollow Reach."""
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
