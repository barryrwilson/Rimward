"""Extract the Independent models for the game mesh packers.

Blender 5.2, e.g. blender -b --factory-startup --disable-autoexec
    --python-exit-code 1 -P scripts/export-independent.py [-- light station ...]
The packed .blend files are primary sources. Only the open in-memory scene
is simplified. out/independent/*.json are local intermediates, in game axes
(X, Z, -Y), with Blender units intact and colors in linear RGB.
"""

import json
from pathlib import Path
import sys
import zlib

import bpy
from mathutils import Matrix
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'out' / 'independent'
SHIPS = ('light', 'ace', 'cutter', 'heavy', 'frigate', 'freighter')
SOURCES = {
    **{k: f'ships/independent/{k}.blend' for k in SHIPS},
    'station': 'stations/independent.blend',
    'gate': 'gates/independent.blend',
    **{k: f'landmarks/independent_{k}.blend' for k in ('wreck', 'beacon', 'monument', 'anomaly')},
}
# The same texel densities as the models' object-space patina nodes.
SCALE = dict(freighter=.56, frigate=.64, heavy=.85, station=.275, gate=.19,
             wreck=.329, beacon=.327, monument=.326, anomaly=.392)
Y_UP = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))


def paint_tile():
    """Bake the packed wear and chipped enamel masks as one repeatable sRGB tile."""
    def mask(name):
        image = bpy.data.images[name]
        if not image.packed_file:
            raise ValueError(f'Missing packed {name}')
        w, h = image.size
        pixels = np.empty(w*h*4, np.float32)
        image.pixels.foreach_get(pixels)
        # Area-filter the studio texture for mipmapping at game scale.
        return pixels.reshape(h//2, 2, w//2, 2, 4)[:, :, :, :, 0].mean(axis=(1, 3))

    chips = mask('abrasion.png')
    grain = mask('wear.png')
    h, w = chips.shape
    # As on the original hulls, oxide gathers around exposed enamel and
    # the underlying grey metal catches slightly more light in deep chips.
    fade = np.interp(grain, [.43, .49, .535, .58, .61], [.56, .90, 1, .86, .53])
    rgba = np.ones((h, w, 4), np.float32)
    for band, rim in enumerate((.68, .53, .41)):
        rgb = fade * np.interp(chips, [.01, .21, .83, 1], [1, rim, .48, .60])
        rgba[:, :, band] = np.round(rgb * 63) / 63
    # Uncoated parts all use (0, 0), the seam between the four corners.
    rgba[np.ix_([0, 1, -2, -1], [0, 1, -2, -1])] = 1
    tile = bpy.data.images.new('Patina', w, h, alpha=False)
    tile.colorspace_settings.name = 'Non-Color'
    tile.pixels.foreach_set(rgba.ravel())
    tile.file_format = 'PNG'
    tile.filepath_raw = str(ROOT / 'public/assets/independent-wear.png')
    tile.save()


def surface(mat):
    inputs = mat.node_tree.nodes['Principled BSDF'].inputs
    strength = inputs['Emission Strength'].default_value
    # Only the warning frame was repainted. Keep the crystal, glass,
    # lettering and lights clear of the chipped enamel layer.
    coated = any(n.type == 'TEX_IMAGE' and n.image and n.image.name == 'abrasion.png'
                 for n in mat.node_tree.nodes)
    return dict(
        name=mat.name,
        coated=coated,
        color=[round(v, 6) for v in mat.diffuse_color[:3]],
        metalness=round(inputs['Metallic'].default_value, 4),
        roughness=.55 if inputs['Base Color'].is_linked else round(inputs['Roughness'].default_value, 4),
        emissive=[round(v * strength, 6) for v in inputs['Emission Color'].default_value[:3]],
    )


def detail(obj, scale):
    # Preserve rounded shoulders and silhouette edges, dropping subpixel
    # fastener bevels. Keep solidify (notably the Light's parabolic dish).
    extent = max(obj.dimensions)
    for mod in obj.modifiers:
        if mod.type == 'BEVEL':
            mod.segments = 1
            mod.show_viewport = extent * scale > .65 and mod.width * scale >= .01
    if obj.type == 'CURVE':
        obj.data.bevel_resolution = 1
    elif obj.type == 'FONT':
        obj.data.resolution_u = 3


def flat(values, precision=6):
    return values.round(precision).reshape(-1).tolist()


def attribute(collection, key, width, dtype=np.float32):
    a = np.empty(len(collection) * width, dtype=dtype)
    collection.foreach_get(key, a)
    return a.reshape(-1, width)


def part(obj, deps, material, mat, scale):
    evaluated = obj.evaluated_get(deps)
    mesh = evaluated.to_mesh()
    transform = Y_UP @ obj.matrix_world
    # Split at hard normals and box-projection seams only. Keep the native
    # triangulation, including curve tubes, raised lettering and open hoops.
    local = attribute(mesh.vertices, 'co', 3).astype(float)
    indices = attribute(mesh.loops, 'vertex_index', 1, np.int32).ravel()
    normals = attribute(mesh.corner_normals, 'vector', 3).astype(float)
    faces = attribute(mesh.loop_triangles, 'loops', 3, np.int32)
    if not len(faces):
        raise ValueError(f'No faces on {obj.name}')
    coated = mat['coated']
    axis = np.zeros(len(indices), dtype=int)
    if coated:
        polygon_normals = attribute(mesh.polygons, 'normal', 3)
        axis = np.repeat(np.abs(polygon_normals).argmax(axis=1),
                         attribute(mesh.polygons, 'loop_total', 1, np.int32).ravel())
    splits = np.column_stack((indices, normals.round(5), axis))
    _, keep, remap = np.unique(splits, axis=0, return_index=True, return_inverse=True)
    pos = local[indices[keep]]
    world = pos @ np.asarray(transform.to_3x3()).T + np.asarray(transform.translation)
    normal = normals[keep] @ np.asarray(transform.to_3x3().inverted())
    # Blender can emit zero normals at the end of a collapsed bevel. Use an
    # adjacent face if one survives the degenerate-triangle filter below.
    lengths = np.linalg.norm(normal, axis=1)
    if (lengths == 0).any():
        for i in np.flatnonzero(lengths == 0):
            incident = remap.ravel()[faces]
            a, b, c = world[incident[(incident == i).any(axis=1)].T]
            candidates = np.cross(b-a, c-a)
            best = candidates[np.linalg.norm(candidates, axis=1).argmax()]
            normal[i] = best if np.linalg.norm(best) else (0, 1, 0)
    normal /= np.linalg.norm(normal, axis=1, keepdims=True)
    tris = remap.ravel()[faces]
    if transform.to_3x3().determinant() < 0:
        tris = tris[:, ::-1]
    a, b, c = world[tris.T]
    tris = tris[np.linalg.norm(np.cross(b-a, c-a), axis=1) > 1e-10]
    color = np.tile(mat['color'], (len(keep), 1))
    uv = np.zeros((len(keep), 2))
    if coated:
        # Stable per-plate offset and service age, independent of build order.
        seed = zlib.crc32(obj.name.encode()) / 2**32
        color *= .72 + .5 * seed
        axes = axis[keep]
        u = np.where(axes == 0, pos[:, 1], pos[:, 0])
        v = np.where(axes == 2, pos[:, 1], pos[:, 2])
        # Game samplers repeat the normalized UV domain 16 times.
        uv = (.355 * scale * np.column_stack((u, v)) + 7.5 + seed) / 16
        if uv.min() < 0 or uv.max() > 1:
            raise ValueError(f'UV overflow on {obj.name}')
    evaluated.to_mesh_clear()
    return dict(name=obj.name, group=obj.users_collection[0].name,
                parent=obj.parent.name if obj.parent else None, material=material,
                position=flat(world), normal=flat(normal, 5), color=flat(color, 5),
                uv=flat(uv), index=tris.ravel().tolist())


def export(key):
    source = ROOT / 'assets-source' / SOURCES[key]
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    if bpy.data.libraries or any(not i.packed_file for i in bpy.data.images if i.source == 'FILE'):
        raise ValueError(f'External resources in {source}')
    if key == 'light':
        paint_tile()
    objects = list(bpy.context.scene.objects)
    pivots = {o.name: list(Y_UP @ o.matrix_world.translation) for o in objects if o.type == 'EMPTY'}
    objects = [o for o in objects if o.type in ('MESH', 'CURVE', 'FONT') and not o.hide_render]
    mats = sorted({o.active_material for o in objects}, key=lambda m: m.name)
    materials = list(map(surface, mats))
    scale = SCALE.get(key, 1)
    for obj in objects:
        detail(obj, scale)
    deps = bpy.context.evaluated_depsgraph_get()
    parts = []
    for obj in objects:
        if len(obj.material_slots) != 1:
            raise ValueError(f'Expected a single paint slot on {obj.name}')
        i = mats.index(obj.active_material)
        parts.append(part(obj, deps, i, materials[i], scale))
    OUT.mkdir(parents=True, exist_ok=True)
    payload = dict(materials=materials, pivots=pivots, parts=parts)
    (OUT / f'{key}.json').write_text(json.dumps(payload, allow_nan=False, separators=(',', ':')), encoding='utf8')
    print(key, len(parts), 'parts,', sum(len(p['index']) // 3 for p in parts), 'triangles', flush=True)


if __name__ == '__main__':
    for key in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []) or SOURCES:
        export(key)
