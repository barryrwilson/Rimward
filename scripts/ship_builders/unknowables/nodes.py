"""Unknowables physical knots — energy cells and sync motes (hull channel).

The plate carries a procession of dark glossy ENERGY CELLS along the
centreline: obsidian pearls of matter inside the field. Those knots, and
the crisp white-gold sync motes, are the only solid bodies this faction
owns. They go on the hull list. The field language (filaments, loops,
arcs, tip) lives in field.py.

THE ANCHOR RULE: this module NEVER queries the envelope. Locations and the
procession span arrive from the class file.

PAINT (dual rule — kit role tags AND skin name selectors must agree;
authored linear 'Col' pigments give obsidian polar sheen and crisp
white-gold contrast against the additive RIMWARD_FIELD):
    energy cell   kit.ROLE_ARMOUR  names 'cell-…'     obsidian pearl #110F1F
    cell link     kit.ROLE_ARMOUR  names 'cell-link-…' dark axial filament
    sync mote     kit.ROLE_ACCENT  names 'mote-…'     white-gold #FFF2B8

Size conventions (verified against the ship_kit.py source):
    kit.sphere  scale is RADII per axis
    kit.strut   real radius between two ship-space points
Cells stay CELL_R. A larger field carries MORE cells via CELL_PITCH, never
bigger cells. Consecutive centres stay under 2*CELL_R - CELL_OVERLAP so
processions remain tightly ordered.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import ship_kit as kit

from . import surface as sf


# Linear-RGB vertex pigments authored directly to 'Col' so cells read as
# deep mirror-gloss obsidian pearls and motes read as bright white-gold gems.
_CELL_DARK = (0.008, 0.007, 0.018)    # deep obsidian core
_CELL_SHEEN = (0.028, 0.026, 0.068)   # subtle indigo polar highlight
_LINK_DARK = (0.010, 0.009, 0.024)    # dark axial filament
_MOTE_GOLD = (0.980, 0.870, 0.480)    # gleaming white-gold
_MOTE_CROWN = (1.000, 0.950, 0.720)   # warm pale-gold highlight


def _shade_smooth_and_paint(obj, base_col, top_col=None):
    """Enable smooth shading, clamp UVs to [0, 1], and author linear 'Col'."""
    if obj is None or obj.type != 'MESH':
        return obj
    mesh = obj.data
    for poly in mesh.polygons:
        poly.use_smooth = True
    # Keep all UV coordinates strictly inside [0, 1] so Meshopt quantization
    # never warns or skips TEXCOORD_0 on cylinder links or spheres.
    for uv_layer in mesh.uv_layers:
        for uv_loop in uv_layer.data:
            u, v = uv_loop.uv
            if u < 0.0 or u > 1.0 or v < 0.0 or v > 1.0:
                uv_loop.uv = (min(1.0, max(0.0, u)), min(1.0, max(0.0, v)))
    mesh.update()
    attr = mesh.color_attributes.get('Col')
    if attr is None:
        attr = mesh.color_attributes.new(
            name='Col', type='FLOAT_COLOR', domain='CORNER',
        )
    if top_col is None or len(mesh.vertices) == 0:
        c = (base_col[0], base_col[1], base_col[2], 1.0)
        for i in range(len(mesh.loops)):
            attr.data[i].color = c
    else:
        zs = [v.co.z for v in mesh.vertices]
        z_lo = min(zs)
        z_span = max(max(zs) - z_lo, 1e-6)
        vcols = []
        for v in mesh.vertices:
            # Smooth polar sheen toward dorsal +Z in Blender space (ship +Y).
            t = (v.co.z - z_lo) / z_span
            s = t * t * (3.0 - 2.0 * t)
            vcols.append((
                base_col[0] + (top_col[0] - base_col[0]) * s,
                base_col[1] + (top_col[1] - base_col[1]) * s,
                base_col[2] + (top_col[2] - base_col[2]) * s,
                1.0,
            ))
        for i, loop in enumerate(mesh.loops):
            attr.data[i].color = vcols[loop.vertex_index]
    mesh.color_attributes.active_color = attr
    return obj


def procession_zs(z0, z1):
    """Return cell-centre z values from z0 to z1 at overlap-safe pitch.

    Uses the tighter of CELL_PITCH and 2*CELL_R - CELL_OVERLAP - 0.02 so
    consecutive centres stay strictly below 2*CELL_R - 0.10.
    """
    lo, hi = (z0, z1) if z0 <= z1 else (z1, z0)
    span = hi - lo
    if span < 1e-6:
        return [lo]
    pitch = sf.cell_link_pitch()
    if pitch <= 1e-6:
        return [lo, hi]
    gaps = int(math.ceil(span / pitch))
    if gaps < 1:
        gaps = 1
    n = gaps + 1
    return [lo + span * float(i) / float(n - 1) for i in range(n)]


def energy_cell(parts, name, hull_mat, loc, detail=3, *, radius=None, segs=None):
    """One smooth dark obsidian glossy sphere of radius CELL_R at ``loc``."""
    r = sf.CELL_R if radius is None else float(radius)
    if segs is None:
        if detail >= 3:
            segs = 20
        elif detail >= 2:
            segs = 14
        elif detail >= 1:
            segs = 10
        else:
            segs = 8
    obj = kit.sphere(
        parts, name, kit.ROLE_ARMOUR, loc,
        (r, r, r), hull_mat, segments=segs,
    )
    if obj is None:
        return []
    _shade_smooth_and_paint(obj, _CELL_DARK, _CELL_SHEEN)
    return [obj]


def cell_procession(parts, name, hull_mat, z0, z1, x, y, detail=3, *, segs=None):
    """A line of CELL_R obsidian spheres from z0 to z1. More cells, never bigger.

    Pitch is reduced until consecutive cells overlap by more than 0.10.
    If a residual gap still appears, a smooth dark axial filament joins the
    pair (not a keel box).
    """
    zs = procession_zs(z0, z1)
    objs = []
    centres = []
    for i, z in enumerate(zs):
        loc = (x, y, z)
        centres.append(loc)
        objs.extend(
            energy_cell(
                parts, '%s-%d' % (name, i), hull_mat, loc, detail, segs=segs,
            )
        )
    limit = 2.0 * sf.CELL_R - sf.CELL_OVERLAP
    for i in range(len(centres) - 1):
        a = centres[i]
        b = centres[i + 1]
        dx = b[0] - a[0]
        dy = b[1] - a[1]
        dz = b[2] - a[2]
        dist = math.sqrt(dx * dx + dy * dy + dz * dz)
        if dist < limit:
            continue
        link = kit.strut(
            parts, '%s-link-%d' % (name, i), kit.ROLE_ARMOUR,
            a, b, hull_mat, 0.048, vertices=8,
        )
        if link is not None:
            _shade_smooth_and_paint(link, _LINK_DARK)
            objs.append(link)
    return objs


def cell_thread(parts, name, hull_mat, a, b, radius=0.045, detail=3):
    """Smooth dark obsidian axial filament linking distant anchor cells."""
    dx = b[0] - a[0]
    dy = b[1] - a[1]
    dz = b[2] - a[2]
    dist = math.sqrt(dx * dx + dy * dy + dz * dz)
    if dist < 0.06:
        return []
    verts = 8 if detail >= 2 else 6
    link = kit.strut(
        parts, name, kit.ROLE_ARMOUR, a, b, hull_mat, radius, vertices=verts,
    )
    if link is None:
        return []
    _shade_smooth_and_paint(link, _LINK_DARK)
    return [link]


def sync_mote(parts, name, hull_mat, loc, detail=3, *, radius=None, segs=None):
    """Crisp white-gold anchor jewel. ROLE_ACCENT. Name prefix ``mote``."""
    r = sf.MOTE_R if radius is None else float(radius)
    if segs is None:
        if detail >= 3:
            segs = 14
        elif detail >= 2:
            segs = 10
        else:
            segs = 8
    obj = kit.sphere(
        parts, name, kit.ROLE_ACCENT, loc,
        (r, r, r), hull_mat, segments=segs,
    )
    if obj is None:
        return []
    _shade_smooth_and_paint(obj, _MOTE_GOLD, _MOTE_CROWN)
    return [obj]
