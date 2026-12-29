"""Seamless periodic procedural texture synthesis engine for Rimward stations.

All generators operate on 100% periodic (toroidal) grids with integer frequencies
and periodic wrapping (`np.roll` / FFT / modulo coordinates) so every output map
tiles seamlessly in X and Y with zero boundary discontinuities.

Coordinate & Normal-Map Contract (locked with src/systems/station-assets.js):
- Images are top-down PNGs: row 0 = top (`v=0`), row H-1 = bottom (`v=1`),
  col 0 = left (`u=0`), col W-1 = right (`u=1`).
- KTX2 encoding uses `isYFlip: false` and Three.js loads with `tex.flipY = false`.
- The tri-planar shader projects vertical walls with `uvX = vec2(p.z, -p.y)`,
  `uvY = vec2(p.x, -p.z)`, `uvZ = vec2(p.x, -p.y)` so PNG top (`row=0`) is `+Y` up
  (arches, windows, and downward drips appear right-side-up on all walls).
- `height_to_normal()` outputs standard OpenGL PNG tangent-space normals:
  `nx = -gx * strength`, `ny = +gy * strength`, `nz = 1.0` (normalized), where
  `gx = dh/d(col)` (right) and `gy = dh/d(row)` (down). A raised boss has
  +R on its right slope and +G on its top slope; flat = (128, 128, 255).
"""

from __future__ import annotations

import math
import os
from pathlib import Path
from typing import Dict, Mapping, Sequence, Tuple, Union

import numpy as np
from PIL import Image

FACTIONS: Tuple[str, ...] = (
    "veridian",
    "freehold",
    "ferrous",
    "redledger",
    "gilded",
    "assembly",
    "congregation",
    "lamplighter",
    "beautiful",
    "unknowables",
    "independent",
    "hollow",
)

# map_name -> (resolution, is_srgb)
MAP_SPECS: Dict[str, Tuple[int, bool]] = {
    "hull_albedo": (1024, True),
    "hull_normal": (1024, False),
    "hull_orm": (1024, False),
    "detail_normal": (512, False),
    "emissive": (512, True),
    "glaze": (512, True),
}

NORMAL_MAPS = frozenset(("hull_normal", "detail_normal"))
SRGB_MAPS = frozenset(("hull_albedo", "emissive", "glaze"))

_SQRT3 = math.sqrt(3.0)


# ---------------------------------------------------------------------------
# Basic deterministic & math utilities
# ---------------------------------------------------------------------------

def rng(seed: int) -> np.random.Generator:
    """Return a deterministic NumPy Generator for an integer seed."""
    return np.random.default_rng(int(seed) & 0xFFFFFFFF)


def coords(size: int) -> Tuple[np.ndarray, np.ndarray]:
    """Return `(u, v)` float32 meshgrids in `[0, 1)` of shape `(size, size)`.

    `u` increases left-to-right (axis 1 / col); `v` increases top-to-bottom (axis 0 / row).
    """
    lin = np.arange(size, dtype=np.float32) / np.float32(size)
    u, v = np.meshgrid(lin, lin, indexing="xy")
    return u, v


def clamp(arr: np.ndarray, lo: float = 0.0, hi: float = 1.0) -> np.ndarray:
    return np.clip(arr, lo, hi).astype(np.float32, copy=False)


def smoothstep(edge0, edge1, x: np.ndarray) -> np.ndarray:
    """Cubic Hermite smoothstep supporting both scalar and array edge bounds."""
    e0 = np.asarray(edge0, dtype=np.float32)
    e1 = np.asarray(edge1, dtype=np.float32)
    denom = e1 - e0
    safe = np.where(np.abs(denom) < 1e-8, np.float32(1.0), denom)
    t = np.where(np.abs(denom) < 1e-8, (x >= e1).astype(np.float32), np.clip((x - e0) / safe, 0.0, 1.0))
    t = t.astype(np.float32, copy=False)
    return t * t * (3.0 - 2.0 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def remap(
    x: np.ndarray,
    in_lo,
    in_hi,
    out_lo=0.0,
    out_hi=1.0,
    do_clamp: bool = True,
) -> np.ndarray:
    lo = np.asarray(in_lo, dtype=np.float32)
    hi = np.asarray(in_hi, dtype=np.float32)
    denom = hi - lo
    safe = np.where(np.abs(denom) < 1e-8, np.float32(1.0), denom)
    t = (x - lo) / safe
    if do_clamp:
        t = np.clip(t, 0.0, 1.0)
    return (out_lo + (out_hi - out_lo) * t).astype(np.float32, copy=False)


def normalize01(x: np.ndarray, eps: float = 1e-6) -> np.ndarray:
    lo = float(np.min(x))
    hi = float(np.max(x))
    if hi - lo < eps:
        return np.zeros_like(x, dtype=np.float32)
    return ((x - lo) / (hi - lo)).astype(np.float32, copy=False)


def rgb(r: float, g: float, b: float) -> np.ndarray:
    """Create a broadcastable `(1, 1, 3)` float32 RGB color."""
    return np.array([r, g, b], dtype=np.float32).reshape(1, 1, 3)


def hex_rgb(code: str) -> np.ndarray:
    """Convert `#RRGGBB` to a broadcastable `(1, 1, 3)` float32 RGB color in `[0, 1]`."""
    s = code.lstrip("#")
    return rgb(
        int(s[0:2], 16) / 255.0,
        int(s[2:4], 16) / 255.0,
        int(s[4:6], 16) / 255.0,
    )


def mix_rgb(c0: np.ndarray, c1: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Blend two `(H, W, 3)` or `(1, 1, 3)` RGB arrays using scalar mask `(H, W)`."""
    m = np.asarray(mask, dtype=np.float32)
    if m.ndim == 2:
        m = m[..., None]
    return (c0 + (c1 - c0) * m).astype(np.float32, copy=False)


def panel_rand(
    id_map: np.ndarray,
    seed: int = 0,
    lo: float = 0.0,
    hi: float = 1.0,
) -> np.ndarray:
    """Deterministic per-ID random float32 field in `[lo, hi]` for panel_id / cell_id maps."""
    x = (id_map.astype(np.uint64) + np.uint64((int(seed) & 0xFFFFFFFF) * 2654435761)) & np.uint64(0xFFFFFFFF)
    x = ((x ^ (x >> np.uint64(16))) * np.uint64(0x45D9F3B)) & np.uint64(0xFFFFFFFF)
    x = ((x ^ (x >> np.uint64(16))) * np.uint64(0x45D9F3B)) & np.uint64(0xFFFFFFFF)
    x = x ^ (x >> np.uint64(16))
    u01 = (x.astype(np.float64) / 4294967295.0).astype(np.float32)
    return (lo + (hi - lo) * u01).astype(np.float32, copy=False)


def periodic_blur(arr: np.ndarray, radius_px: float) -> np.ndarray:
    """Exact 100% periodic isotropic Gaussian blur via 2D real FFT.

    Accepts `(H, W)` scalar or `(H, W, C)` arrays. `radius_px` is sigma in pixels.
    """
    sigma = float(radius_px)
    if sigma <= 0.05:
        return np.asarray(arr, dtype=np.float32).copy()
    a = np.asarray(arr, dtype=np.float32)
    h, w = a.shape[:2]
    fy = np.fft.fftfreq(h).astype(np.float32)[:, None]
    fx = np.fft.rfftfreq(w).astype(np.float32)[None, :]
    # Fourier transform of Gaussian exp(-x^2 / (2*sigma^2)) is exp(-2*pi^2*sigma^2*f^2)
    kernel = np.exp(-2.0 * (math.pi ** 2) * (sigma ** 2) * (fx * fx + fy * fy)).astype(np.float32)
    if a.ndim == 2:
        spec = np.fft.rfft2(a)
        return np.fft.irfft2(spec * kernel, s=(h, w)).astype(np.float32)
    out = np.empty_like(a, dtype=np.float32)
    for c in range(a.shape[2]):
        spec = np.fft.rfft2(a[..., c])
        out[..., c] = np.fft.irfft2(spec * kernel, s=(h, w)).astype(np.float32)
    return out


def sample_periodic(arr: np.ndarray, u: np.ndarray, v: np.ndarray) -> np.ndarray:
    """Bilinear periodic sample of `(H, W)` or `(H, W, C)` array at normalized `(u, v)`."""
    a = np.asarray(arr, dtype=np.float32)
    h, w = a.shape[:2]
    x = np.mod(u, 1.0) * w
    y = np.mod(v, 1.0) * h
    x0 = np.floor(x).astype(np.int32) % w
    y0 = np.floor(y).astype(np.int32) % h
    x1 = (x0 + 1) % w
    y1 = (y0 + 1) % h
    tx = (x - np.floor(x)).astype(np.float32)
    ty = (y - np.floor(y)).astype(np.float32)
    if a.ndim == 3:
        tx = tx[..., None]
        ty = ty[..., None]
    top = a[y0, x0] * (1.0 - tx) + a[y0, x1] * tx
    bot = a[y1, x0] * (1.0 - tx) + a[y1, x1] * tx
    return (top * (1.0 - ty) + bot * ty).astype(np.float32, copy=False)


def warp_coords(
    size: int,
    freq: int = 4,
    amp: float = 0.04,
    octaves: int = 3,
    seed: int = 0,
) -> Tuple[np.ndarray, np.ndarray]:
    """Return periodically domain-warped `(u_w, v_w)` coordinates in `[0, 1)`."""
    u, v = coords(size)
    dx = fbm(size, base_freq=freq, octaves=octaves, seed=seed + 101) - 0.5
    dy = fbm(size, base_freq=freq, octaves=octaves, seed=seed + 211) - 0.5
    return np.mod(u + dx * amp, 1.0).astype(np.float32), np.mod(v + dy * amp, 1.0).astype(np.float32)


# ---------------------------------------------------------------------------
# Periodic procedural noise primitives
# ---------------------------------------------------------------------------

def _parse_freq(freq: Union[int, Tuple[int, int]]) -> Tuple[int, int]:
    if isinstance(freq, (tuple, list)):
        return max(1, int(freq[0])), max(1, int(freq[1]))
    f = max(1, int(freq))
    return f, f


def value_noise(
    size: int,
    freq: Union[int, Tuple[int, int]] = 4,
    seed: int = 0,
) -> np.ndarray:
    """100% periodic quintic-interpolated 2D value noise in `[0, 1]`.

    `freq` may be an integer or `(freq_x, freq_y)` tuple of positive integers.
    """
    fx, fy = _parse_freq(freq)
    grid = rng(seed).random((fy, fx), dtype=np.float32)
    gx = (np.arange(size, dtype=np.float32) * (fx / float(size)))
    gy = (np.arange(size, dtype=np.float32) * (fy / float(size)))
    x0 = np.floor(gx).astype(np.int32) % fx
    y0 = np.floor(gy).astype(np.int32) % fy
    x1 = (x0 + 1) % fx
    y1 = (y0 + 1) % fy
    tx = gx - np.floor(gx)
    ty = gy - np.floor(gy)
    # Quintic fade 6t^5 - 15t^4 + 10t^3 for C2 continuity
    sx = (tx * tx * tx * (tx * (tx * 6.0 - 15.0) + 10.0)).astype(np.float32)[None, :]
    sy = (ty * ty * ty * (ty * (ty * 6.0 - 15.0) + 10.0)).astype(np.float32)[:, None]

    c00 = grid[np.ix_(y0, x0)]
    c10 = grid[np.ix_(y0, x1)]
    c01 = grid[np.ix_(y1, x0)]
    c11 = grid[np.ix_(y1, x1)]
    top = c00 + (c10 - c00) * sx
    bot = c01 + (c11 - c01) * sx
    return (top + (bot - top) * sy).astype(np.float32, copy=False)


def fbm(
    size: int,
    base_freq: Union[int, Tuple[int, int]] = 4,
    octaves: int = 5,
    persistence: float = 0.5,
    lacunarity: int = 2,
    seed: int = 0,
) -> np.ndarray:
    """100% periodic fractal Brownian motion in `[0, 1]`."""
    fx, fy = _parse_freq(base_freq)
    lac = max(2, int(lacunarity))
    total = np.zeros((size, size), dtype=np.float32)
    amp = 1.0
    amp_sum = 0.0
    for i in range(max(1, int(octaves))):
        n = value_noise(size, (min(size, fx), min(size, fy)), seed=seed + i * 7919)
        total += n * amp
        amp_sum += amp
        amp *= persistence
        fx *= lac
        fy *= lac
    return (total / max(amp_sum, 1e-6)).astype(np.float32, copy=False)


def ridged_fbm(
    size: int,
    base_freq: Union[int, Tuple[int, int]] = 4,
    octaves: int = 5,
    persistence: float = 0.5,
    lacunarity: int = 2,
    sharpness: float = 2.0,
    seed: int = 0,
) -> np.ndarray:
    """100% periodic ridged multifractal noise in `[0, 1]` (crisp creases & strata)."""
    fx, fy = _parse_freq(base_freq)
    lac = max(2, int(lacunarity))
    total = np.zeros((size, size), dtype=np.float32)
    amp = 1.0
    amp_sum = 0.0
    for i in range(max(1, int(octaves))):
        n = value_noise(size, (min(size, fx), min(size, fy)), seed=seed + i * 6271)
        ridge = 1.0 - np.abs(2.0 * n - 1.0)
        if sharpness != 1.0:
            ridge = np.power(np.clip(ridge, 0.0, 1.0), sharpness)
        total += ridge * amp
        amp_sum += amp
        amp *= persistence
        fx *= lac
        fy *= lac
    return (total / max(amp_sum, 1e-6)).astype(np.float32, copy=False)


def worley(
    size: int,
    cells: Union[int, Tuple[int, int]] = 8,
    jitter: float = 0.85,
    seed: int = 0,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """100% periodic toroidal Worley / Voronoi cellular field.

    Returns `(f1, f2_minus_f1, cell_id)`:
    - `f1`: float32 distance to nearest cell point (in cell units, ~`[0, 0.9]`).
    - `f2_minus_f1`: float32 exact edge distance (`0` on Voronoi ridge, positive inside).
    - `cell_id`: int32 unique cell index in `[0, cx*cy - 1]`.
    """
    cx, cy = _parse_freq(cells)
    gen = rng(seed)
    j = float(np.clip(jitter, 0.0, 0.98))
    off_x = (0.5 - 0.5 * j) + gen.random((cy, cx), dtype=np.float32) * j
    off_y = (0.5 - 0.5 * j) + gen.random((cy, cx), dtype=np.float32) * j

    gx = np.arange(size, dtype=np.float32) * (cx / float(size))
    gy = np.arange(size, dtype=np.float32) * (cy / float(size))
    ix = np.floor(gx).astype(np.int32)
    iy = np.floor(gy).astype(np.int32)
    fx = (gx - ix).astype(np.float32)[None, :]
    fy = (gy - iy).astype(np.float32)[:, None]

    d1_sq = np.full((size, size), 1e9, dtype=np.float32)
    d2_sq = np.full((size, size), 1e9, dtype=np.float32)
    best_id = np.zeros((size, size), dtype=np.int32)

    for dy in (-1, 0, 1):
        ny = (iy + dy) % cy
        for dx in (-1, 0, 1):
            nx = (ix + dx) % cx
            px = dx + off_x[np.ix_(ny, nx)]
            py = dy + off_y[np.ix_(ny, nx)]
            ddx = px - fx
            ddy = py - fy
            dist_sq = ddx * ddx + ddy * ddy
            cid = (ny[:, None] * cx + nx[None, :]).astype(np.int32)

            closer1 = dist_sq < d1_sq
            closer2 = (~closer1) & (dist_sq < d2_sq)
            d2_sq = np.where(closer1, d1_sq, np.where(closer2, dist_sq, d2_sq))
            d1_sq = np.where(closer1, dist_sq, d1_sq)
            best_id = np.where(closer1, cid, best_id)

    f1 = np.sqrt(np.maximum(d1_sq, 0.0)).astype(np.float32)
    f2 = np.sqrt(np.maximum(d2_sq, 0.0)).astype(np.float32)
    f2_minus_f1 = np.maximum(f2 - f1, 0.0).astype(np.float32)
    return f1, f2_minus_f1, best_id


def directional_grain(
    size: int,
    freq_x: int = 64,
    freq_y: int = 6,
    octaves: int = 3,
    seed: int = 0,
) -> np.ndarray:
    """100% periodic anisotropic brushed-metal / machined-alloy surface grain in `[0, 1]`."""
    return fbm(size, base_freq=(freq_x, freq_y), octaves=octaves, persistence=0.55, seed=seed)


# ---------------------------------------------------------------------------
# Architectural cladding, hex tiling, masonry, and surface detail primitives
# ---------------------------------------------------------------------------

def panel_layout(
    size: int,
    cols: int = 4,
    rows: int = 4,
    bevel_px: int = 5,
    groove_px: int = 3,
    sub_prob: float = 0.6,
    max_depth: int = 2,
    seed: int = 0,
) -> Dict[str, np.ndarray]:
    """Recursive subdivided periodic sci-fi cladding plates with bevels & grooves.

    Returns dict with `(size, size)` arrays:
    - `height`: float32 `[0, 1]` beveled plate heights (0 in grooves, ~0.68..0.96 on plates)
    - `panel_id`: int32 unique ID per panel
    - `edge`: float32 `[0, 1]` bevel rim mask (1 on chamfered edge, 0 in flat center/groove)
    - `seam`: float32 `[0, 1]` expansion groove mask (1 inside groove)
    - `center_mask`: float32 `[0, 1]` safe interior plate mask away from bevels/grooves
    - `fx`, `fy`: float32 `[0, 1)` normalized local panel coordinates
    """
    gen = rng(seed)
    cols = max(1, int(cols))
    rows = max(1, int(rows))

    # Build initial integer pixel bounds summing exactly to `size`
    xs = [round(i * size / cols) for i in range(cols + 1)]
    ys = [round(j * size / rows) for j in range(rows + 1)]

    rects = []
    min_dim = max(int((bevel_px + groove_px) * 3.5), 24)

    def _subdivide(x0: int, y0: int, x1: int, y1: int, depth: int) -> None:
        w = x1 - x0
        h = y1 - y0
        if depth >= max_depth or (w < min_dim * 2 and h < min_dim * 2) or gen.random() > sub_prob:
            rects.append((x0, y0, x1, y1))
            return
        can_x = w >= min_dim * 2
        can_y = h >= min_dim * 2
        if can_x and can_y:
            split_x = (w > h * 1.15) or (not (h > w * 1.15) and gen.random() < 0.5)
        else:
            split_x = can_x
        ratio = float(gen.choice([0.333, 0.5, 0.5, 0.667]))
        if split_x:
            xm = x0 + max(min_dim, min(w - min_dim, int(round(w * ratio))))
            _subdivide(x0, y0, xm, y1, depth + 1)
            _subdivide(xm, y0, x1, y1, depth + 1)
        else:
            ym = y0 + max(min_dim, min(h - min_dim, int(round(h * ratio))))
            _subdivide(x0, y0, x1, ym, depth + 1)
            _subdivide(x0, ym, x1, y1, depth + 1)

    for j in range(rows):
        for i in range(cols):
            _subdivide(xs[i], ys[j], xs[i + 1], ys[j + 1], 0)

    height = np.zeros((size, size), dtype=np.float32)
    panel_id = np.zeros((size, size), dtype=np.int32)
    edge = np.zeros((size, size), dtype=np.float32)
    seam = np.zeros((size, size), dtype=np.float32)
    center_mask = np.zeros((size, size), dtype=np.float32)
    fx = np.zeros((size, size), dtype=np.float32)
    fy = np.zeros((size, size), dtype=np.float32)

    g_half = max(0.5, float(groove_px) * 0.5)
    b_width = max(1.0, float(bevel_px))

    for pid, (x0, y0, x1, y1) in enumerate(rects, start=1):
        w = x1 - x0
        h = y1 - y0
        px = np.arange(w, dtype=np.float32)[None, :] + 0.5
        py = np.arange(h, dtype=np.float32)[:, None] + 0.5
        dx = np.minimum(px, w - px)
        dy = np.minimum(py, h - py)
        d = np.minimum(dx, dy)

        plate_elev = np.float32(0.72 + gen.random() * 0.24)
        # Groove: d < g_half; Bevel: g_half <= d < g_half + b_width; Flat top: d >= g_half + b_width
        ramp = smoothstep(g_half, g_half + b_width, d)
        seam_local = 1.0 - smoothstep(max(0.0, g_half - 0.8), g_half + 0.8, d)
        edge_local = smoothstep(max(0.0, g_half - 0.5), g_half + b_width * 0.45, d) * (
            1.0 - smoothstep(g_half + b_width * 0.65, g_half + b_width * 1.45, d)
        )
        margin = g_half + b_width + max(4.0, min(w, h) * 0.08)
        center_local = smoothstep(margin, margin + 3.0, d)

        height[y0:y1, x0:x1] = ramp * plate_elev
        panel_id[y0:y1, x0:x1] = pid
        seam[y0:y1, x0:x1] = seam_local
        edge[y0:y1, x0:x1] = edge_local
        center_mask[y0:y1, x0:x1] = center_local
        fx[y0:y1, x0:x1] = (px / float(w))
        fy[y0:y1, x0:x1] = (py / float(h))

    return {
        "height": height,
        "panel_id": panel_id,
        "edge": edge,
        "seam": seam,
        "center_mask": center_mask,
        "fx": fx,
        "fy": fy,
    }


def hex_layout(
    size: int,
    cols: int = 6,
    rows: int | None = None,
    bevel_px: int = 4,
    groove_px: int = 3,
    seed: int = 0,
) -> Dict[str, np.ndarray]:
    """100% seamless periodic pointy-top hexagonal honeycomb tiling.

    `rows` defaults to the nearest even integer matching regular-hex aspect ratio
    (`2 * round(cols / sqrt(3))`), guaranteeing exact periodicity in both X and Y.
    Returns dict `{height, cell_id, edge, seam, dist, fx, fy}`.
    """
    cx = max(2, int(cols))
    if rows is None:
        cy = max(2, 2 * int(round(cx / _SQRT3)))
    else:
        cy = max(2, int(rows))
        if cy % 2 != 0:
            cy += 1

    cell_w = float(size) / cx
    cell_h = float(size) / cy
    # Normalize metric to pixel units of the hex apothem (half cell_w)
    apothem_px = cell_w * 0.5

    x_px = (np.arange(size, dtype=np.float32) + 0.5)[None, :]
    y_px = (np.arange(size, dtype=np.float32) + 0.5)[:, None]

    # Candidate row indices and col indices around each pixel
    r_base = np.floor(y_px / cell_h).astype(np.int32)
    best_dist = np.full((size, size), 1e9, dtype=np.float32)
    best_id = np.zeros((size, size), dtype=np.int32)
    best_dx = np.zeros((size, size), dtype=np.float32)
    best_dy = np.zeros((size, size), dtype=np.float32)

    for dr in (-1, 0, 1):
        rr = r_base + dr
        rr_mod = np.mod(rr, cy)
        row_shift = (rr_mod & 1).astype(np.float32) * (0.5 * cell_w)
        c_base = np.floor((x_px - row_shift) / cell_w).astype(np.int32)
        cy_center = (rr.astype(np.float32) + 0.5) * cell_h
        dy_px = y_px - cy_center
        for dc in (-1, 0, 1):
            cc = c_base + dc
            cc_mod = np.mod(cc, cx)
            cx_center = (cc.astype(np.float32) + 0.5) * cell_w + row_shift
            dx_px = x_px - cx_center
            # Euclidean distance picks exact Voronoi hex ownership (staggered regular lattice)
            # Scale y slightly by (cell_w * sqrt(3)/2) / cell_h so Voronoi cells are exact hexagons
            y_scale = (cell_w * (_SQRT3 * 0.5)) / cell_h
            # Hex infinity norm: exact distance to hex boundary in normalized apothem units
            ax = np.abs(dx_px) / apothem_px
            ay = np.abs(dy_px * y_scale) / apothem_px
            hdist = np.maximum(ax, 0.5 * ax + (_SQRT3 * 0.5) * ay)

            closer = hdist < best_dist
            cid = (rr_mod * cx + cc_mod + 1).astype(np.int32)
            best_dist = np.where(closer, hdist, best_dist)
            best_id = np.where(closer, cid, best_id)
            best_dx = np.where(closer, dx_px / apothem_px, best_dx)
            best_dy = np.where(closer, dy_px / (cell_h * 0.5), best_dy)

    # Distance inward from hex edge in pixels
    edge_px = np.maximum(0.0, (1.0 - best_dist) * apothem_px)
    g_half = max(0.5, float(groove_px) * 0.5)
    b_width = max(1.0, float(bevel_px))

    elev = panel_rand(best_id, seed=seed, lo=0.72, hi=0.96)
    ramp = smoothstep(g_half, g_half + b_width, edge_px)
    seam = 1.0 - smoothstep(max(0.0, g_half - 0.8), g_half + 0.8, edge_px)
    edge = smoothstep(max(0.0, g_half - 0.5), g_half + b_width * 0.45, edge_px) * (
        1.0 - smoothstep(g_half + b_width * 0.65, g_half + b_width * 1.45, edge_px)
    )

    return {
        "height": (ramp * elev).astype(np.float32),
        "cell_id": best_id,
        "edge": edge.astype(np.float32),
        "seam": seam.astype(np.float32),
        "dist": clamp(best_dist, 0.0, 1.0),
        "fx": clamp(best_dx * 0.5 + 0.5, 0.0, 1.0),
        "fy": clamp(best_dy * 0.5 + 0.5, 0.0, 1.0),
    }


def brick_layout(
    size: int,
    cols: int = 8,
    rows: int = 16,
    stagger: float = 0.5,
    mortar_px: int = 4,
    bevel_px: int = 4,
    seed: int = 0,
) -> Dict[str, np.ndarray]:
    """100% periodic staggered masonry / armor-strake course tiling.

    Returns dict `{height, cell_id, edge, seam, fx, fy}`.
    """
    cx = max(1, int(cols))
    cy = max(2, int(rows))
    if cy % 2 != 0 and abs(stagger) > 1e-4:
        cy += 1
    u, v = coords(size)
    row_f = v * cy
    row_i = np.floor(row_f).astype(np.int32) % cy
    fy = (row_f - np.floor(row_f)).astype(np.float32)

    shift = (row_i & 1).astype(np.float32) * float(stagger)
    col_f = np.mod(u * cx + shift, float(cx))
    col_i = np.floor(col_f).astype(np.int32) % cx
    fx = (col_f - np.floor(col_f)).astype(np.float32)

    cell_w = float(size) / cx
    cell_h = float(size) / cy
    dx = np.minimum(fx, 1.0 - fx) * cell_w
    dy = np.minimum(fy, 1.0 - fy) * cell_h
    d = np.minimum(dx, dy)

    g_half = max(0.5, float(mortar_px) * 0.5)
    b_width = max(1.0, float(bevel_px))
    cell_id = (row_i * cx + col_i + 1).astype(np.int32)
    elev = panel_rand(cell_id, seed=seed, lo=0.72, hi=0.96)
    ramp = smoothstep(g_half, g_half + b_width, d)
    seam = 1.0 - smoothstep(max(0.0, g_half - 0.8), g_half + 0.8, d)
    edge = smoothstep(max(0.0, g_half - 0.5), g_half + b_width * 0.45, d) * (
        1.0 - smoothstep(g_half + b_width * 0.65, g_half + b_width * 1.45, d)
    )
    return {
        "height": (ramp * elev).astype(np.float32),
        "cell_id": cell_id,
        "edge": edge.astype(np.float32),
        "seam": seam.astype(np.float32),
        "fx": fx,
        "fy": fy,
    }


def rivet_grid(
    size: int,
    cols: int = 4,
    rows: int = 4,
    inset_px: float = 10.0,
    spacing_px: float = 20.0,
    radius: float = 2.4,
    seed: int = 0,
) -> np.ndarray:
    """Periodic hemispherical bolt/rivet rows aligned along a `cols x rows` panel perimeter."""
    out = np.zeros((size, size), dtype=np.float32)
    cell_w = float(size) / max(1, int(cols))
    cell_h = float(size) / max(1, int(rows))
    r = max(1.0, float(radius))
    r2 = r * r
    rad_i = int(math.ceil(r + 1.0))

    # Build periodic rivet centers in one cell, then broadcast across all cells
    # Actually splatting onto a periodic accumulator is fast and exact!
    pts = []
    inset = min(float(inset_px), min(cell_w, cell_h) * 0.25)
    n_x = max(2, int(round((cell_w - 2 * inset) / max(spacing_px, r * 2.5))) + 1)
    n_y = max(2, int(round((cell_h - 2 * inset) / max(spacing_px, r * 2.5))) + 1)
    xs_local = np.linspace(inset, cell_w - inset, n_x)
    ys_local = np.linspace(inset, cell_h - inset, n_y)

    gen = rng(seed)
    for cj in range(rows):
        y0 = cj * cell_h
        for ci in range(cols):
            x0 = ci * cell_w
            for lx in xs_local:
                pts.append((x0 + lx, y0 + inset))
                pts.append((x0 + lx, y0 + cell_h - inset))
            for ly in ys_local[1:-1]:
                pts.append((x0 + inset, y0 + ly))
                pts.append((x0 + cell_w - inset, y0 + ly))

    # Precompute dome stamp
    ks = np.arange(-rad_i, rad_i + 1, dtype=np.float32)
    kx, ky = np.meshgrid(ks, ks, indexing="xy")
    dist2 = kx * kx + ky * ky
    stamp = np.sqrt(np.maximum(0.0, 1.0 - dist2 / r2)).astype(np.float32)
    # Soft anti-aliased skirt
    stamp *= (1.0 - smoothstep(r - 0.6, r + 0.5, np.sqrt(dist2)))
    iy_off = np.arange(-rad_i, rad_i + 1, dtype=np.int32)[:, None]
    ix_off = np.arange(-rad_i, rad_i + 1, dtype=np.int32)[None, :]

    for px, py in pts:
        cx_i = int(round(px)) % size
        cy_i = int(round(py)) % size
        jitter_h = 0.88 + 0.12 * float(gen.random())
        ys = (cy_i + iy_off) % size
        xs = (cx_i + ix_off) % size
        out[ys, xs] = np.maximum(out[ys, xs], stamp * jitter_h)

    return out


def add_rivets_along_seams(
    height: np.ndarray,
    edge_mask: np.ndarray,
    spacing: int = 18,
    radius: float = 2.2,
    bump: float = 0.22,
) -> np.ndarray:
    """Add periodic hemispherical rivets wherever `edge_mask` follows panel seams.

    Places rivets on a periodic lattice of period `spacing` (rounded to a divisor
    of image size for 100% seamlessness) masked by `edge_mask > 0.35`.
    """
    size = height.shape[0]
    # Pick integer cell count closest to size / spacing for exact periodicity
    count = max(4, int(round(size / max(4.0, float(spacing)))))
    step = float(size) / count
    u_px = (np.arange(size, dtype=np.float32) + 0.5)[None, :]
    v_px = (np.arange(size, dtype=np.float32) + 0.5)[:, None]
    dx = np.mod(u_px, step) - step * 0.5
    dy = np.mod(v_px, step) - step * 0.5
    dist = np.sqrt(dx * dx + dy * dy)
    r = max(1.0, float(radius))
    dome = np.sqrt(np.maximum(0.0, 1.0 - (dist / r) ** 2)) * (1.0 - smoothstep(r - 0.6, r + 0.4, dist))
    # Evaluate edge_mask at cell centers so partial rivets never clip awkwardly
    cx_idx = np.clip((np.floor(u_px / step) * step + step * 0.5).astype(np.int32), 0, size - 1)
    cy_idx = np.clip((np.floor(v_px / step) * step + step * 0.5).astype(np.int32), 0, size - 1)
    active = (edge_mask[cy_idx, cx_idx] > 0.35).astype(np.float32)
    return clamp(height + dome * active * float(bump), 0.0, 1.0)


def louver_pattern(size: int, pitch_px: int = 8, vertical: bool = False) -> np.ndarray:
    """Periodic sawtooth angled cooling-vent / radiator slat pattern in `[0, 1]`."""
    count = max(4, int(round(size / max(2.0, float(pitch_px)))))
    u, v = coords(size)
    axis = u if vertical else v
    phase = np.mod(axis * count, 1.0)
    # Angled slat ramp with crisp undercut drop
    slat = smoothstep(0.0, 0.14, phase) * (1.0 - 0.85 * smoothstep(0.18, 0.94, phase))
    return slat.astype(np.float32)


def add_louvers(
    height: np.ndarray,
    mask: np.ndarray,
    pitch_px: int = 8,
    depth: float = 0.35,
    vertical: bool = False,
) -> np.ndarray:
    """Carve crisp cooling-vent / radiator louvers into `height` where `mask > 0`."""
    size = height.shape[0]
    slat = louver_pattern(size, pitch_px=pitch_px, vertical=vertical)
    m = clamp(mask, 0.0, 1.0)
    # Carve recessed louver bay then raise angled slats inside
    recessed = np.maximum(0.0, height - float(depth) * (1.0 - slat * 0.72))
    return lerp(height, recessed, m).astype(np.float32)


def add_bolted_hatches(
    size: int,
    panel_id: np.ndarray,
    count: int = 6,
    seed: int = 0,
) -> Dict[str, np.ndarray]:
    """Generate bolted rectangular maintenance hatches on selected panels.

    Returns dict `{height, mask, bolts, seam}` in float32 `[0, 1]`.
    """
    gen = rng(seed)
    ids = np.unique(panel_id)
    ids = ids[ids > 0]
    mask = np.zeros((size, size), dtype=np.float32)
    seam = np.zeros((size, size), dtype=np.float32)
    bolts = np.zeros((size, size), dtype=np.float32)
    hatch_h = np.zeros((size, size), dtype=np.float32)

    if len(ids) == 0 or count <= 0:
        return {"height": hatch_h, "mask": mask, "bolts": bolts, "seam": seam}

    chosen = gen.choice(ids, size=min(int(count), len(ids)), replace=False)
    for pid in chosen:
        ys, xs = np.where(panel_id == pid)
        if len(xs) == 0:
            continue
        x0, x1 = int(xs.min()), int(xs.max())
        y0, y1 = int(ys.min()), int(ys.max())
        w, h = x1 - x0, y1 - y0
        if w < 44 or h < 44:
            continue
        # Place hatch neatly inside the panel center
        hw = int(w * (0.42 + gen.random() * 0.16))
        hh = int(h * (0.42 + gen.random() * 0.16))
        hx0 = x0 + (w - hw) // 2
        hy0 = y0 + (h - hh) // 2
        hx1 = hx0 + hw
        hy1 = hy0 + hh

        px = np.arange(hw, dtype=np.float32)[None, :] + 0.5
        py = np.arange(hh, dtype=np.float32)[:, None] + 0.5
        dx = np.minimum(px, hw - px)
        dy = np.minimum(py, hh - py)
        # Chamfered / rounded box SDF
        corner = min(8.0, min(hw, hh) * 0.16)
        cx_d = np.maximum(0.0, corner - dx)
        cy_d = np.maximum(0.0, corner - dy)
        d = np.minimum(dx, dy) - (np.sqrt(cx_d * cx_d + cy_d * cy_d) - np.maximum(cx_d, cy_d))

        m_loc = smoothstep(0.0, 2.0, d)
        s_loc = smoothstep(0.0, 1.5, d) * (1.0 - smoothstep(2.5, 4.5, d))
        h_loc = smoothstep(3.0, 7.0, d) * 0.85

        # Corner bolts
        b_loc = np.zeros((hh, hw), dtype=np.float32)
        inset = min(10.0, min(hw, hh) * 0.2)
        for bx in (inset, hw - inset):
            for by in (inset, hh - inset):
                bd = np.sqrt((px - bx) ** 2 + (py - by) ** 2)
                b_loc = np.maximum(b_loc, 1.0 - smoothstep(1.8, 3.2, bd))

        mask[hy0:hy1, hx0:hx1] = np.maximum(mask[hy0:hy1, hx0:hx1], m_loc)
        seam[hy0:hy1, hx0:hx1] = np.maximum(seam[hy0:hy1, hx0:hx1], s_loc)
        bolts[hy0:hy1, hx0:hx1] = np.maximum(bolts[hy0:hy1, hx0:hx1], b_loc)
        hatch_h[hy0:hy1, hx0:hx1] = np.maximum(hatch_h[hy0:hy1, hx0:hx1], h_loc)

    return {"height": hatch_h, "mask": mask, "bolts": bolts, "seam": seam}


def corrugation(
    size: int,
    freq: int = 32,
    vertical: bool = True,
    sharpness: float = 1.6,
) -> np.ndarray:
    """Periodic corrugated sheet-metal / ISO container trapezoidal ribbing in `[0, 1]`."""
    u, v = coords(size)
    axis = u if vertical else v
    s = np.sin(axis * (2.0 * math.pi * max(1, int(freq))))
    # Softened square/trapezoidal rib via tanh
    rib = np.tanh(s * float(sharpness)) / math.tanh(float(sharpness))
    return (0.5 + 0.5 * rib).astype(np.float32)


def diamond_plate(size: int, freq: int = 32) -> np.ndarray:
    """Periodic anti-slip industrial diamond-plate tread lozenges in `[0, 1]`."""
    f = max(2, int(freq))
    if f % 2 != 0:
        f += 1
    u, v = coords(size)
    gx = u * f
    gy = v * f
    ix = np.floor(gx).astype(np.int32)
    iy = np.floor(gy).astype(np.int32)
    fx = (gx - ix - 0.5).astype(np.float32)
    fy = (gy - iy - 0.5).astype(np.float32)
    # Alternate +45 / -45 degree lozenges on checkerboard cells
    parity = ((ix + iy) & 1).astype(np.float32)
    rx = fx * 0.70710677 + fy * 0.70710677
    ry = -fx * 0.70710677 + fy * 0.70710677
    a = np.where(parity > 0.5, rx, ry)
    b = np.where(parity > 0.5, ry, rx)
    d = np.sqrt((a / 0.34) ** 2 + (b / 0.11) ** 2)
    return clamp(1.0 - smoothstep(0.65, 1.0, d), 0.0, 1.0)


def chevron_band(
    size: int,
    y0: float,
    y1: float,
    stripes: int = 8,
    slant: float = 1.0,
) -> np.ndarray:
    """Periodic diagonal hazard caution-chevron mask in `[0, 1]` for normalized band `[y0, y1]`.

    `y0`, `y1` are normalized in `[0, 1]` (or pixel coords if > 1.0).
    """
    u, v = coords(size)
    if y0 > 1.0 or y1 > 1.0:
        y0 = float(y0) / size
        y1 = float(y1) / size
    n = max(1, int(stripes))
    band = smoothstep(y0, y0 + 2.0 / size, v) * (1.0 - smoothstep(y1 - 2.0 / size, y1, v))
    phase = np.mod((u + v * float(slant)) * n, 1.0)
    stripe = smoothstep(0.02, 0.06, phase) * (1.0 - smoothstep(0.48, 0.52, phase))
    return (band * stripe).astype(np.float32)


def streaks(
    size: int,
    count: int = 60,
    length_px: int = 140,
    width_px: float = 5.0,
    seed: int = 0,
    downward: bool = True,
) -> np.ndarray:
    """100% periodic vertical oil / rust / soot weathering streaks in `[0, 1]`.

    With `downward=True`, streaks originate sharp at the top and taper smoothly downward
    (increasing row index = `-Y` world on station walls).
    """
    gen = rng(seed)
    out = np.zeros((size, size), dtype=np.float32)
    x_grid = np.arange(size, dtype=np.float32)
    y_grid = np.arange(size, dtype=np.float32)

    for _ in range(max(1, int(count))):
        sx = float(gen.random() * size)
        sy = float(gen.random() * size)
        length = max(16.0, float(length_px) * (0.45 + gen.random() * 1.1))
        width = max(1.2, float(width_px) * (0.55 + gen.random() * 1.15))
        amp = float(0.45 + gen.random() * 0.55)

        # Periodic distance in X
        dx = np.abs(x_grid - sx)
        dx = np.minimum(dx, size - dx)
        # Only touch columns within 3*width for speed
        x_mask = dx < (width * 3.0)
        xs = np.where(x_mask)[0]
        if len(xs) == 0:
            continue
        x_prof = np.exp(-0.5 * (dx[xs] / width) ** 2).astype(np.float32)

        # Periodic forward distance in Y
        if downward:
            dy = np.mod(y_grid - sy, float(size))
        else:
            dy = np.mod(sy - y_grid, float(size))
        y_mask = dy < length
        ys = np.where(y_mask)[0]
        if len(ys) == 0:
            continue
        t = dy[ys] / length
        y_prof = (smoothstep(0.0, 0.06, t) * np.power(1.0 - t, 1.7)).astype(np.float32)

        out[np.ix_(ys, xs)] = np.maximum(
            out[np.ix_(ys, xs)],
            (y_prof[:, None] * x_prof[None, :]) * amp,
        )

    # Subtle organic breakup so streaks look like real grime, not airbrush strokes
    breakup = 0.65 + 0.55 * fbm(size, base_freq=(16, 6), octaves=3, seed=seed + 313)
    return clamp(out * breakup, 0.0, 1.0)


# ---------------------------------------------------------------------------
# Architectural emissive windows, arches & stained-glass lancets
# ---------------------------------------------------------------------------

def window_grid(
    size: int,
    cols: int = 16,
    rows: int = 12,
    mullion_x: float = 0.14,
    mullion_y: float = 0.18,
    lit_prob: float = 0.82,
    blind_prob: float = 0.35,
    seed: int = 0,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Periodic multi-story architectural window grid with mullions, blinds & room gradients.

    Returns `(lit_mask, room_tone, warmth, frame_mask)` float32 arrays in `[0, 1]`.
    """
    gen = rng(seed)
    cx = max(1, int(cols))
    cy = max(1, int(rows))
    u, v = coords(size)

    gx = u * cx
    gy = v * cy
    ix = np.floor(gx).astype(np.int32) % cx
    iy = np.floor(gy).astype(np.int32) % cy
    fx = (gx - np.floor(gx)).astype(np.float32)
    fy = (gy - np.floor(gy)).astype(np.float32)

    # Anti-aliased window opening inside cell
    aa_x = max(0.015, 1.5 * cx / size)
    aa_y = max(0.015, 1.5 * cy / size)
    mx = float(np.clip(mullion_x * 0.5, 0.02, 0.42))
    my = float(np.clip(mullion_y * 0.5, 0.02, 0.42))

    open_x = smoothstep(mx - aa_x, mx + aa_x, fx) * (1.0 - smoothstep(1.0 - mx - aa_x, 1.0 - mx + aa_x, fx))
    open_y = smoothstep(my - aa_y, my + aa_y, fy) * (1.0 - smoothstep(1.0 - my - aa_y, 1.0 - my + aa_y, fy))
    pane = open_x * open_y
    frame_mask = clamp(1.0 - pane, 0.0, 1.0)

    # Per-window occupancy, brightness, warmth, and partial Venetian blinds
    lit_grid = (gen.random((cy, cx)) < float(lit_prob)).astype(np.float32)
    tone_grid = (0.68 + 0.32 * gen.random((cy, cx))).astype(np.float32)
    warm_grid = gen.random((cy, cx)).astype(np.float32)
    has_blind = (gen.random((cy, cx)) < float(blind_prob)).astype(np.float32)
    blind_drop = (0.28 + 0.48 * gen.random((cy, cx))).astype(np.float32)

    lit_cell = lit_grid[iy, ix]
    tone_cell = tone_grid[iy, ix]
    warmth = warm_grid[iy, ix]
    b_en = has_blind[iy, ix]
    b_lvl = blind_drop[iy, ix]

    # Normalized interior coordinates [0, 1] inside the glass pane (0=top ceiling, 1=bottom sill)
    py_in = clamp((fy - my) / max(1.0 - 2.0 * my, 0.1), 0.0, 1.0)
    px_in = clamp((fx - mx) / max(1.0 - 2.0 * mx, 0.1), 0.0, 1.0)

    # Subtle Venetian blind shading on upper portion + horizontal slat ripples
    slat_wave = 0.72 + 0.28 * np.sin(py_in * 24.0)
    in_blind = (1.0 - smoothstep(b_lvl - 0.04, b_lvl + 0.04, py_in)) * b_en
    blind_atten = 1.0 - in_blind * (0.62 * (1.0 - 0.25 * slat_wave))

    # Realistic room illumination: brighter upper ceiling glow + subtle wall vignette
    ceiling_grad = 1.05 - 0.24 * py_in
    side_vig = 0.88 + 0.12 * np.sin(px_in * math.pi)
    dim_room = 0.14 + 0.08 * (1.0 - py_in)

    room_tone = clamp(
        lerp(dim_room, tone_cell * ceiling_grad * side_vig * blind_atten, lit_cell),
        0.0,
        1.0,
    )
    lit_mask = clamp(pane * lerp(0.18, blind_atten, lit_cell), 0.0, 1.0)
    return lit_mask, room_tone, warmth, frame_mask


def arched_windows(
    size: int,
    cols: int = 8,
    rows: int = 4,
    arch_style: str = "round",
    mullion_x: float = 0.18,
    mullion_y: float = 0.16,
    lit_prob: float = 0.86,
    lattice: bool = True,
    seed: int = 0,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Periodic arched palace / cathedral windows pointing UP (`row=0` top).

    `arch_style`: `'round'` (Imperial Gilded) or `'pointed'` (Gothic Congregation).
    Returns `(lit_mask, room_tone, warmth, frame_mask)`.
    """
    gen = rng(seed)
    cx = max(1, int(cols))
    cy = max(1, int(rows))
    u, v = coords(size)

    gx = u * cx
    gy = v * cy
    ix = np.floor(gx).astype(np.int32) % cx
    iy = np.floor(gy).astype(np.int32) % cy
    fx = (gx - np.floor(gx)).astype(np.float32)
    fy = (gy - np.floor(gy)).astype(np.float32)

    mx = float(np.clip(mullion_x * 0.5, 0.04, 0.36))
    my = float(np.clip(mullion_y * 0.5, 0.04, 0.32))
    # Map cell into local [-1, 1] horizontally, [0, 1] vertically (0=top, 1=bottom)
    lx = (fx - 0.5) / max(0.5 - mx, 0.1)
    ly = (fy - my) / max(1.0 - 2.0 * my, 0.1)

    aa = max(0.02, 2.0 * cx / size)
    # Arch spring line at ly = spring_y (below it is rectangular, above it is arch)
    spring_y = 0.38
    above = ly < spring_y
    dy_arch = np.maximum(0.0, spring_y - ly) / max(spring_y, 0.05)  # 0 at spring, 1 at apex

    if arch_style == "pointed":
        # Gothic equilateral pointed arch: two intersecting circles centered at x = +/- 0.45
        d_left = np.sqrt((lx + 0.45) ** 2 + (dy_arch * 1.18) ** 2) - 1.45
        d_right = np.sqrt((lx - 0.45) ** 2 + (dy_arch * 1.18) ** 2) - 1.45
        arch_sdf = np.maximum(d_left, d_right)
    else:
        # Imperial semicircular arch
        arch_sdf = np.sqrt(lx * lx + dy_arch * dy_arch) - 1.0

    rect_sdf = np.maximum(np.abs(lx) - 1.0, np.maximum(-ly, ly - 1.0))
    win_sdf = np.where(above, np.maximum(arch_sdf, -ly), rect_sdf)
    pane = 1.0 - smoothstep(-aa, aa, win_sdf)

    # Optional delicate gilded/iron lattice muntins inside the glass
    if lattice:
        v_bar = 1.0 - smoothstep(0.04, 0.08, np.abs(lx))
        h_bar1 = 1.0 - smoothstep(0.025, 0.055, np.abs(ly - spring_y))
        h_bar2 = 1.0 - smoothstep(0.02, 0.045, np.abs(ly - 0.70))
        diag = 1.0 - smoothstep(0.04, 0.08, np.abs(np.mod((lx + ly * 1.6) * 2.5, 1.0) - 0.5) * 2.0)
        diag2 = 1.0 - smoothstep(0.04, 0.08, np.abs(np.mod((lx - ly * 1.6) * 2.5, 1.0) - 0.5) * 2.0)
        muntin = np.maximum(np.maximum(v_bar, np.maximum(h_bar1, h_bar2)), np.maximum(diag, diag2) * 0.45)
        pane = pane * (1.0 - muntin * 0.78)

    frame_mask = clamp(1.0 - pane, 0.0, 1.0)
    lit_grid = (gen.random((cy, cx)) < float(lit_prob)).astype(np.float32)
    tone_grid = (0.72 + 0.28 * gen.random((cy, cx))).astype(np.float32)
    warm_grid = (0.35 + 0.65 * gen.random((cy, cx))).astype(np.float32)

    lit_cell = lit_grid[iy, ix]
    tone_cell = tone_grid[iy, ix]
    warmth = warm_grid[iy, ix]

    # Chandelier / altar glow brightest in upper-middle gallery
    glow = 0.82 + 0.26 * np.exp(-((lx * 0.8) ** 2 + ((ly - 0.42) * 1.8) ** 2))
    room_tone = clamp(lerp(0.16, tone_cell * glow, lit_cell), 0.0, 1.0)
    lit_mask = clamp(pane * lerp(0.22, 1.0, lit_cell), 0.0, 1.0)
    return lit_mask, room_tone, warmth, frame_mask


def stained_glass_lancets(
    size: int,
    cols: int = 8,
    rows: int = 2,
    seed: int = 0,
) -> Dict[str, np.ndarray]:
    """Authentic Gothic leaded stained-glass lancet windows with rose-tracery medallions.

    Returns dict `{lit_mask, rgb, frame_mask, rose_mask}` where `rgb` is float32 `(size, size, 3)`.
    """
    gen = rng(seed)
    cx = max(2, int(cols))
    cy = max(1, int(rows))
    u, v = coords(size)

    gx = u * cx
    gy = v * cy
    ix = np.floor(gx).astype(np.int32) % cx
    iy = np.floor(gy).astype(np.int32) % cy
    fx = (gx - np.floor(gx)).astype(np.float32)
    fy = (gy - np.floor(gy)).astype(np.float32)

    lx = (fx - 0.5) / 0.40  # [-1.25, 1.25]
    ly = (fy - 0.06) / 0.88  # [0, 1] inside lancet
    aa = max(0.02, 2.2 * cx / size)

    # Outer pointed Gothic lancet opening
    spring_y = 0.34
    dy_a = np.maximum(0.0, spring_y - ly) / spring_y
    d_l = np.sqrt((lx + 0.42) ** 2 + (dy_a * 1.15) ** 2) - 1.42
    d_r = np.sqrt((lx - 0.42) ** 2 + (dy_a * 1.15) ** 2) - 1.42
    arch_sdf = np.maximum(d_l, d_r)
    rect_sdf = np.maximum(np.abs(lx) - 1.0, np.maximum(-ly, ly - 1.0))
    outer_sdf = np.where(ly < spring_y, np.maximum(arch_sdf, -ly), rect_sdf)
    opening = 1.0 - smoothstep(-aa, aa, outer_sdf)

    # Rose medallion circle in the tympanum + twin sub-lancet mullion below
    rose_r = np.sqrt(lx * lx + ((ly - 0.24) * 2.35) ** 2)
    rose_ring = 1.0 - smoothstep(0.04, 0.10, np.abs(rose_r - 0.52))
    rose_mask = (1.0 - smoothstep(0.46, 0.52, rose_r)) * opening
    # Spokes inside rose window
    angle = np.arctan2((ly - 0.24) * 2.35, lx)
    spokes = (1.0 - smoothstep(0.06, 0.14, np.abs(np.sin(angle * 4.0)))) * rose_mask

    # Central stone mullion below rose + horizontal iron transoms
    center_mul = (1.0 - smoothstep(0.04, 0.09, np.abs(lx))) * smoothstep(0.32, 0.36, ly)
    transoms = 1.0 - smoothstep(0.015, 0.032, np.abs(np.mod(ly * 5.0, 1.0) - 0.5) * 2.0)
    # Diamond lead-came quarry grid
    q1 = 1.0 - smoothstep(0.04, 0.085, np.abs(np.mod((lx * 2.5 + ly * 7.5), 1.0) - 0.5) * 2.0)
    q2 = 1.0 - smoothstep(0.04, 0.085, np.abs(np.mod((lx * 2.5 - ly * 7.5), 1.0) - 0.5) * 2.0)
    lead_came = np.maximum(q1, q2) * 0.72

    tracery = np.maximum.reduce([rose_ring, spokes * 0.85, center_mul, transoms * 0.7, lead_came * 0.65])
    glass = clamp(opening * (1.0 - tracery * 0.90), 0.0, 1.0)
    frame_mask = clamp(1.0 - glass, 0.0, 1.0)

    # Rich stained glass palette: candlelit gold/amber body + violet/ruby/sapphire jewel accents
    pane_x = np.floor((lx + 1.0) * 3.0).astype(np.int32)
    pane_y = np.floor(ly * 8.0).astype(np.int32)
    pane_id = (iy * 97 + ix * 31 + pane_y * 13 + pane_x * 7).astype(np.int32)
    jewel_r = panel_rand(pane_id, seed=seed + 17)
    cell_lum = (0.76 + 0.24 * gen.random((cy, cx))).astype(np.float32)[iy, ix]

    # Base luminous candlelit amber-gold
    c_amber = rgb(1.00, 0.78, 0.38)
    c_ivory = rgb(1.00, 0.92, 0.74)
    c_violet = rgb(0.68, 0.44, 0.96)
    c_crimson = rgb(0.95, 0.36, 0.44)
    c_cyan = rgb(0.46, 0.80, 0.98)

    col = mix_rgb(c_amber, c_ivory, smoothstep(0.25, 0.85, jewel_r))
    col = mix_rgb(col, c_violet, smoothstep(0.76, 0.84, jewel_r) * 0.72)
    col = mix_rgb(col, c_crimson, smoothstep(0.88, 0.94, jewel_r) * 0.65)
    # Rose medallion glows brighter gold/cyan-violet jewel
    rose_col = mix_rgb(c_ivory, c_cyan, smoothstep(0.15, 0.48, rose_r))
    col = mix_rgb(col, rose_col, rose_mask * 0.78)

    # Dark stone surround / lead frame carries tiny ambient bounce (~0.09)
    dark_stone = rgb(0.08, 0.08, 0.11)
    lit_rgb = mix_rgb(dark_stone, col * cell_lum[..., None], glass)
    return {
        "lit_mask": glass,
        "rgb": clamp(lit_rgb, 0.0, 1.0),
        "frame_mask": frame_mask,
        "rose_mask": rose_mask.astype(np.float32),
    }


# ---------------------------------------------------------------------------
# Normal maps, cavity AO, ORM packing, and verified PNG export
# ---------------------------------------------------------------------------

def height_to_normal(height: np.ndarray, strength: float = 3.5) -> np.ndarray:
    """Convert periodic float heightfield `[0, 1]` to OpenGL PNG tangent-space normal uint8 `(H, W, 3)`.

    Uses periodic 3x3 Scharr derivatives via `np.roll`:
    - `nx = -gx * strength` (`+R` on right-facing slopes)
    - `ny = +gy * strength` (`+G` on top-facing slopes; matches shader `v = -p.y` with `flipY=false`)
    - `nz = 1.0`, normalized and quantized to `[0, 255]` (`flat = (128, 128, 255)`).
    """
    h = np.asarray(height, dtype=np.float32)
    h_tl = np.roll(np.roll(h, 1, axis=0), 1, axis=1)
    h_tc = np.roll(h, 1, axis=0)
    h_tr = np.roll(np.roll(h, 1, axis=0), -1, axis=1)
    h_ml = np.roll(h, 1, axis=1)
    h_mr = np.roll(h, -1, axis=1)
    h_bl = np.roll(np.roll(h, -1, axis=0), 1, axis=1)
    h_bc = np.roll(h, -1, axis=0)
    h_br = np.roll(np.roll(h, -1, axis=0), -1, axis=1)

    # Scharr derivatives: gx = dh/d(col) rightwards, gy = dh/d(row) downwards
    gx = (3.0 * (h_tr - h_tl) + 10.0 * (h_mr - h_ml) + 3.0 * (h_br - h_bl)) * (1.0 / 32.0)
    gy = (3.0 * (h_bl - h_tl) + 10.0 * (h_bc - h_tc) + 3.0 * (h_br - h_tr)) * (1.0 / 32.0)

    s = float(strength)
    nx = -gx * s
    ny = +gy * s
    nz = np.ones_like(nx, dtype=np.float32)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    nx *= inv_len
    ny *= inv_len
    nz *= inv_len

    out = np.empty(h.shape + (3,), dtype=np.uint8)
    out[..., 0] = np.clip(np.round((nx * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    out[..., 1] = np.clip(np.round((ny * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    out[..., 2] = np.clip(np.round((nz * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    return out


def blend_normals(n_a: np.ndarray, n_b: np.ndarray, weight: float = 1.0) -> np.ndarray:
    """Whiteout blend of two uint8 `(H, W, 3)` tangent-space normal maps."""
    a = (n_a.astype(np.float32) / 255.0) * 2.0 - 1.0
    b = (n_b.astype(np.float32) / 255.0) * 2.0 - 1.0
    w = float(weight)
    nx = a[..., 0] + b[..., 0] * w
    ny = a[..., 1] + b[..., 1] * w
    nz = np.maximum(0.05, a[..., 2] * lerp(1.0, b[..., 2], min(w, 1.0)))
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    out = np.empty_like(n_a, dtype=np.uint8)
    out[..., 0] = np.clip(np.round((nx * inv_len * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    out[..., 1] = np.clip(np.round((ny * inv_len * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    out[..., 2] = np.clip(np.round((nz * inv_len * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    return out


def height_to_ao(
    height: np.ndarray,
    radii: Sequence[float] = (3, 9, 21),
    strength: float = 1.1,
    floor: float = 0.35,
) -> np.ndarray:
    """Multi-scale periodic cavity ambient occlusion from heightfield -> float32 `[floor, 1.0]`."""
    h = np.asarray(height, dtype=np.float32)
    cav = np.zeros_like(h, dtype=np.float32)
    weights = [1.0 / (i + 1.0) for i in range(len(radii))]
    w_sum = sum(weights) or 1.0
    for r, w in zip(radii, weights):
        local_mean = periodic_blur(h, float(r))
        cav += np.maximum(0.0, local_mean - h) * (w / w_sum)
    # Normalize cavity depth gently so strength=1.1 produces strong crisp crevice AO
    ao = 1.0 - cav * (float(strength) * 2.8)
    return clamp(ao, float(floor), 1.0)


def pack_orm(ao: np.ndarray, roughness: np.ndarray, metalness: np.ndarray) -> np.ndarray:
    """Pack linear AO (R), roughness (G), and metalness (B) float arrays into uint8 `(H, W, 3)`."""
    r = clamp(ao, 0.35, 1.0)
    g = clamp(roughness, 0.12, 0.96)
    b = clamp(metalness, 0.04, 0.96)
    stacked = np.stack([r, g, b], axis=-1)
    return np.clip(np.round(stacked * 255.0), 0, 255).astype(np.uint8)


def to_rgb_u8(arr: np.ndarray) -> np.ndarray:
    """Convert `(H, W)` grayscale or `(H, W, 3)` float `[0, 1]` / uint8 array to contiguous uint8 RGB."""
    a = np.asarray(arr)
    if a.ndim == 2:
        a = np.repeat(a[..., None], 3, axis=-1)
    if a.ndim != 3 or a.shape[2] != 3:
        raise ValueError(f"Expected (H, W) or (H, W, 3) array, got shape {a.shape}")
    if a.dtype == np.uint8:
        return np.ascontiguousarray(a)
    return np.ascontiguousarray(np.clip(np.round(a * 255.0), 0, 255).astype(np.uint8))


def save_faction_maps(
    out_dir: Union[str, os.PathLike],
    maps_dict: Mapping[str, np.ndarray],
) -> Dict[str, Dict[str, float]]:
    """Validate and atomically write all 6 faction PNG maps to `out_dir`.

    Validates exact keys, exact dimensions (1024/512), non-constant variance,
    normal-map Z validity (`mean nz > 0.5`), and logs seam continuity metrics.
    Returns per-map QA statistics dict.
    """
    out_path = Path(out_dir)
    out_path.mkdir(parents=True, exist_ok=True)

    missing = [k for k in MAP_SPECS if k not in maps_dict]
    if missing:
        raise ValueError(f"Missing required station maps for {out_path.name}: {missing}")

    stats: Dict[str, Dict[str, float]] = {}
    for name, (expected_size, is_srgb) in MAP_SPECS.items():
        img = to_rgb_u8(maps_dict[name])
        h, w, c = img.shape
        if (h, w, c) != (expected_size, expected_size, 3):
            raise ValueError(
                f"{out_path.name}/{name}: expected {(expected_size, expected_size, 3)}, got {img.shape}"
            )

        arr_f = img.astype(np.float32) / 255.0
        # Variance & constant-channel checks
        std_all = float(np.std(arr_f))
        if std_all < 0.004:
            raise ValueError(f"{out_path.name}/{name}: near-constant map (std={std_all:.5f})")

        if name in NORMAL_MAPS:
            # Verify R and G carry real surface detail and B stays positive (+Z outward)
            if int(img[..., 0].max()) == int(img[..., 0].min()) or int(img[..., 1].max()) == int(img[..., 1].min()):
                raise ValueError(f"{out_path.name}/{name}: flat R or G normal channel")
            mean_nz = float(np.mean(arr_f[..., 2] * 2.0 - 1.0))
            if mean_nz <= 0.5:
                raise ValueError(f"{out_path.name}/{name}: invalid normal mean nz={mean_nz:.3f} (must be > 0.5)")
        else:
            for ch in range(3):
                if int(img[..., ch].max()) == int(img[..., ch].min()):
                    raise ValueError(f"{out_path.name}/{name}: constant channel {ch}")

        # Atomic PNG write
        target = out_path / f"{name}.png"
        tmp = out_path / f".{name}.tmp.png"
        Image.fromarray(img, mode="RGB").save(tmp, format="PNG", compress_level=6)
        os.replace(tmp, target)

        luma = arr_f[..., 0] * 0.299 + arr_f[..., 1] * 0.587 + arr_f[..., 2] * 0.114
        # Periodic wrap continuity (mean abs pixel jump across opposite borders)
        seam_x = float(np.mean(np.abs(arr_f[:, 0, :] - arr_f[:, -1, :])))
        seam_y = float(np.mean(np.abs(arr_f[0, :, :] - arr_f[-1, :, :])))
        stats[name] = {
            "size": float(expected_size),
            "mean_luma": round(float(np.mean(luma)), 4),
            "min": round(float(np.min(arr_f)), 4),
            "max": round(float(np.max(arr_f)), 4),
            "std": round(std_all, 4),
            "mean_r": round(float(np.mean(arr_f[..., 0])), 4),
            "mean_g": round(float(np.mean(arr_f[..., 1])), 4),
            "mean_b": round(float(np.mean(arr_f[..., 2])), 4),
            "seam_diff": round(max(seam_x, seam_y), 4),
            "srgb": 1.0 if is_srgb else 0.0,
        }

    return stats
