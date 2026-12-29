"""Build RIMWARD authored hero landmark .blend source files and GLB LOD assets.

Mirrors scripts/build-station-assets.py for authored hero landmarks:
  - Runs in Blender 5.2 background mode.
  - Emits one .blend source (assets-source/landmarks/<id>.blend) on lod0 and
    three LOD GLBs (public/assets/landmarks/<id>/lod{0,1,2}.glb).
  - Preserves exact node hierarchy for runtime PBR/IBL, selective HDR bloom,
    spin groups, and FX anchors:
      RIMWARD_LANDMARK_ROOT (Empty at origin, scale 1)
        ├── RIMWARD_HULL             (static opaque hull/stone/alloy, COLOR_0)
        ├── RIMWARD_EMISSIVE         (static HDR glowing accents/runes/lamps)
        ├── RIMWARD_GLAZE            (optional reflective glass/ice/crystal)
        ├── RIMWARD_FIELD            (optional additive energy/lensing geometry)
        ├── RIMWARD_SPIN_GROUP       (optional rotating subassembly)
        │     ├── RIMWARD_SPIN_HULL
        │     ├── RIMWARD_SPIN_EMISSIVE
        │     ├── RIMWARD_SPIN_GLAZE
        │     └── RIMWARD_SPIN_FIELD
        └── RIMWARD_FX_ANCHOR_*      (optional empties for runtime beams/halos)

Usage:
  "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b ^
    -P scripts/build-landmark-assets.py -- [ids...]
"""
from pathlib import Path
import sys
import math
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from landmark_kit import hex_rgba, assemble_landmark
from landmark_builders import LANDMARK_BUILDERS, list_builders

ROOT = Path.cwd()
SOURCE_ROOT = ROOT / 'assets-source' / 'landmarks'
DELIVERY_ROOT = ROOT / 'public' / 'assets' / 'landmarks'

LOD_FEATURES = {'lod0': 3, 'lod1': 2, 'lod2': 1}
LOD_TRI_LIMITS = {'lod0': 120000, 'lod1': 55000, 'lod2': 22000}


def clear_scene():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for datablocks in (
        bpy.data.materials,
        bpy.data.meshes,
        bpy.data.curves,
        bpy.data.cameras,
        bpy.data.lights,
    ):
        for data in list(datablocks):
            datablocks.remove(data)
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)


def make_material(name, color, metallic, roughness, emission=False,
                  use_vertex_color=True, emission_strength=2.2):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = color
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    if emission:
        bsdf.inputs['Emission Color'].default_value = color
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    if use_vertex_color:
        vc = tree.nodes.new('ShaderNodeVertexColor')
        vc.layer_name = 'Col'
        vc.location = (-300, 200)
        tree.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
        if emission:
            tree.links.new(vc.outputs['Color'], bsdf.inputs['Emission Color'])
    return mat


def _count_tris(meshes):
    total = 0
    for obj in meshes:
        if obj is None or obj.type != 'MESH':
            continue
        for poly in obj.data.polygons:
            total += max(1, len(poly.vertices) - 2)
    return total


def _apply_lod_decimation(meshes, lod, meta):
    """Apply clean COLLAPSE decimation if requested or if a lower LOD exceeds budget."""
    if lod == 'lod0':
        return
    explicit_ratio = meta.get(f'{lod}_decimate_ratio')
    total_tris = _count_tris(meshes)
    budget = int(LOD_TRI_LIMITS[lod] * 0.92)
    ratio = None
    if explicit_ratio is not None:
        ratio = max(0.15, min(1.0, float(explicit_ratio)))
    elif total_tris > budget and total_tris > 0:
        ratio = max(0.15, min(0.95, budget / float(total_tris)))
    if ratio is None or ratio >= 0.99:
        return
    for obj in meshes:
        if obj is None or obj.type != 'MESH' or len(obj.data.polygons) < 64:
            continue
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        dec = obj.modifiers.new(f'Rimward_Decimate_{lod}', 'DECIMATE')
        dec.decimate_type = 'COLLAPSE'
        dec.ratio = ratio
        dec.use_collapse_triangulate = False
        bpy.ops.object.modifier_apply(modifier=dec.name)


def _log_bounds(hero_id, lod, meshes):
    bpy.context.view_layer.update()
    lo = Vector((math.inf, math.inf, math.inf))
    hi = Vector((-math.inf, -math.inf, -math.inf))
    for obj in meshes:
        if obj is None or obj.type != 'MESH':
            continue
        mw = obj.matrix_world
        for v in obj.data.vertices:
            p = mw @ v.co
            tx, ty, tz = p.x, p.z, -p.y
            lo.x = min(lo.x, tx)
            lo.y = min(lo.y, ty)
            lo.z = min(lo.z, tz)
            hi.x = max(hi.x, tx)
            hi.y = max(hi.y, ty)
            hi.z = max(hi.z, tz)
    if math.isfinite(lo.x):
        print(
            f'  [{hero_id}/{lod}] bounds: x[{lo.x:.2f},{hi.x:.2f}] '
            f'y[{lo.y:.2f},{hi.y:.2f}] z[{lo.z:.2f},{hi.z:.2f}]',
            flush=True,
        )


def build_landmark(hero_id, lod):
    clear_scene()
    builder = LANDMARK_BUILDERS[hero_id]
    detail = LOD_FEATURES[lod]

    default_palette = {
        'base': '#727882',
        'panel': '#8B929D',
        'accent': '#C68B49',
        'emissive': '#FFDCA0',
    }
    palette = dict(default_palette)
    if hasattr(builder, 'PALETTE') and isinstance(builder.PALETTE, dict):
        palette.update(builder.PALETTE)

    hull_mat = make_material(
        'RIMWARD_HULL', hex_rgba(palette['base']),
        0.48, 0.54, emission=False, use_vertex_color=True,
    )
    emissive_mat = make_material(
        'RIMWARD_EMISSIVE', hex_rgba(palette['emissive']),
        0.0, 0.30, emission=True, use_vertex_color=True,
        emission_strength=2.2,
    )
    glaze_mat = make_material(
        'RIMWARD_GLAZE', hex_rgba(palette['emissive']),
        0.16, 0.14, emission=True, use_vertex_color=True,
        emission_strength=0.90,
    )
    field_mat = make_material(
        'RIMWARD_FIELD', hex_rgba(palette['emissive'], alpha=0.78),
        0.0, 0.16, emission=True, use_vertex_color=True,
        emission_strength=2.4,
    )

    buckets = {
        'hull': [],
        'emissive': [],
        'glaze': [],
        'field': [],
        'spin_hull': [],
        'spin_emissive': [],
        'spin_glaze': [],
        'spin_field': [],
    }
    mats = {
        'hull': hull_mat,
        'emissive': emissive_mat,
        'glaze': glaze_mat,
        'field': field_mat,
    }

    build_fn = builder.build if hasattr(builder, 'build') else builder
    meta = build_fn(buckets, mats, detail) or {}
    if isinstance(meta.get('palette'), dict):
        palette.update(meta['palette'])

    # Apply optional material overrides returned by builder
    if 'hull_metallic' in meta or 'hull_roughness' in meta:
        bsdf = hull_mat.node_tree.nodes.get('Principled BSDF')
        if 'hull_metallic' in meta:
            bsdf.inputs['Metallic'].default_value = float(meta['hull_metallic'])
        if 'hull_roughness' in meta:
            bsdf.inputs['Roughness'].default_value = float(meta['hull_roughness'])
    if 'emissive_strength' in meta:
        bsdf = emissive_mat.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Emission Strength'].default_value = float(meta['emissive_strength'])

    root, merged_meshes = assemble_landmark(buckets, palette, meta)
    _apply_lod_decimation(merged_meshes, lod, meta)
    _log_bounds(hero_id, lod, merged_meshes)

    tris = _count_tris(merged_meshes)
    verts = sum(len(m.data.vertices) for m in merged_meshes)
    print(f'  [{hero_id}/{lod}] verts={verts} tris={tris}', flush=True)

    bpy.context.view_layer.objects.active = root
    root.select_set(True)
    return root


def export_glb(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format='GLB',
        use_selection=True,
        export_materials='EXPORT',
        export_apply=True,
        export_animations=False,
        export_yup=True,
    )


def parse_targets(argv):
    if '--' not in argv:
        return list_builders()
    user_args = argv[argv.index('--') + 1:]
    ids = [a for a in user_args if not a.startswith('-')]
    if not ids:
        return list_builders()
    unknown = [i for i in ids if i not in LANDMARK_BUILDERS]
    if unknown:
        raise SystemExit(f'unknown landmark target(s): {", ".join(unknown)}')
    return ids


if __name__ == '__main__':
    targets = parse_targets(sys.argv[1:])
    if not targets:
        print(
            'No landmark builders registered in scripts/landmark_builders/__init__.py; nothing to bake.',
            flush=True,
        )
        sys.exit(0)
    for hero_id in targets:
        if hero_id in ('hr_first_wreck', 'hr_quiet_beacon'):
            print('Skipping Hollow Reach. Use export-hollow.py and build-hollow-places.mjs.')
            continue
        for lod in ('lod0', 'lod1', 'lod2'):
            build_landmark(hero_id, lod)
            out_glb = DELIVERY_ROOT / hero_id / f'{lod}.glb'
            export_glb(out_glb)
            print(f'exported {out_glb.relative_to(ROOT)}', flush=True)
            if lod == 'lod0':
                src_blend = SOURCE_ROOT / f'{hero_id}.blend'
                src_blend.parent.mkdir(parents=True, exist_ok=True)
                bpy.ops.wm.save_as_mainfile(filepath=str(src_blend), check_existing=False)
                print(f'saved {src_blend.relative_to(ROOT)}', flush=True)
