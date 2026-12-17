"""Extract the twelve packed Hollow Reach studies with Blender 5.2.

blender -b --factory-startup --disable-autoexec --python-exit-code 1 \
  -P scripts/export-hollow.py [-- light station ...]
Only the in-memory copy is changed. Game-space positions keep the original
working units. Linear vertex colors carry the ceramic finish through batching.
"""

import json
from pathlib import Path
from runpy import run_path
import sys
import zlib

import bpy
import numpy as np

# Reuse the same mesh extraction, axis conversion and subpixel bevel policy
# as Independent. Its wear masks and Independent-specific export never run.
common = run_path(str(Path(__file__).with_name('export-independent.py')))
Y_UP = common['Y_UP']
ROOT = common['ROOT']
OUT = ROOT / 'out' / 'hollow'
SOURCES = {
    **{k: f'ships/hollow/{k}.blend' for k in common['SHIPS']},
    'station': 'stations/hollow.blend',
    'gate': 'gates/hollow.blend',
    'wreck': 'landmarks/hr_first_wreck.blend',
    'beacon': 'landmarks/hr_quiet_beacon.blend',
    'monument': 'landmarks/hr_monument.blend',
    'anomaly': 'landmarks/hr_anomaly.blend',
}


def movements(scene, empties):
    """Read the authored rotation axes at maximum excursion, in game space."""
    data = {}
    for obj in empties:
        if 'mechanism' not in obj:
            continue
        spec = dict(obj.items())
        scene.frame_set(1 + spec['cycle_frames'] // 4)
        axis = obj.matrix_world.to_quaternion().axis
        if spec.get('range_deg', 0) < 0:
            axis.negate()
        spec['axis'] = [round(v, 6) for v in Y_UP.to_3x3() @ axis]
        data[obj.name] = spec
    scene.frame_set(1)
    return data


def finish(piece, mat, grain):
    # Sample the packed box-projected ceramic at vertices. Large painted
    # panels vary subtly, with no extra sampler, tile or material draw call.
    p = np.array(piece['position']).reshape(-1, 3)
    n = np.abs(np.array(piece['normal']).reshape(-1, 3))
    proj = np.argmax(n, axis=1)
    u = np.where(proj == 0, p[:, 2], p[:, 0])
    v = np.where(proj == 1, p[:, 2], p[:, 1])
    h, w = grain.shape
    value = grain[np.floor(v*.28*h).astype(int) % h, np.floor(u*.28*w).astype(int) % w]
    seed = zlib.crc32(piece['name'].encode()) / 2**32
    tone = np.interp(value, [.30, .55, .69], [.78, 1, 1.20]) * (.91 + seed*.18)
    piece['color'] = common['flat'](tone[:, None] * mat['color'], 5)


def export(key):
    source = ROOT / 'assets-source' / SOURCES[key]
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    if bpy.data.libraries or any(not i.packed_file for i in bpy.data.images if i.source == 'FILE'):
        raise ValueError(f'External resources in {source}')
    image = bpy.data.images['ceramic.png']
    pixels = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(pixels)
    grain = pixels.reshape(image.size[1], image.size[0], 4)[:, :, 0]
    scene = bpy.context.scene
    empties = [o for o in scene.objects if o.type == 'EMPTY']
    motion = movements(scene, empties)
    pivots = {o.name: list(Y_UP @ o.matrix_world.translation) for o in empties}
    objects = [o for o in scene.objects if o.type in ('MESH', 'CURVE', 'FONT') and not o.hide_render]
    mats = sorted({o.active_material for o in objects}, key=lambda m: m.name)
    materials = list(map(common['surface'], mats))
    ceramics = [any(n.type == 'TEX_IMAGE' and n.image == image for n in mat.node_tree.nodes) for mat in mats]
    scale = common['SCALE'].get(key, 1)
    for obj in objects:
        common['detail'](obj, scale)
    deps = bpy.context.evaluated_depsgraph_get()
    parts = []
    for obj in objects:
        if len(obj.material_slots) != 1:
            raise ValueError(f'Expected a single finish on {obj.name}')
        i = mats.index(obj.active_material)
        piece = common['part'](obj, deps, i, materials[i], scale)
        if ceramics[i]:
            finish(piece, materials[i], grain)
        parts.append(piece)
    OUT.mkdir(parents=True, exist_ok=True)
    payload = dict(materials=materials, pivots=pivots, motion=motion, parts=parts)
    (OUT / f'{key}.json').write_text(json.dumps(payload, allow_nan=False, separators=(',', ':')), encoding='utf8')
    print(key, len(parts), 'parts,', sum(len(p['index']) // 3 for p in parts), 'triangles', flush=True)


if __name__ == '__main__':
    for key in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []) or SOURCES:
        export(key)
