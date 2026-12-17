"""Build RIMWARD faction jump gate .blend source files and GLB LOD assets.

Mirrors scripts/build-station-assets.py and scripts/build-ship-assets.py:
  - Builds in Blender 5.2 background mode at canonical 1x bore scale (BORE = 30),
    which runtime gate-assets.js scales 4x (BORE = 120, ~360-430u megagates).
  - Emits one .blend source (assets-source/gates/<faction>.blend) and
    three LOD GLBs (public/assets/gates/<faction>/lod{0,1,2}.glb).
  - Preserves exact node hierarchy for runtime PBR/IBL, HDR bloom, and
    rotating shutter ring:
      RIMWARD_GATE_ROOT (Empty at origin, scale 1)
        ├── RIMWARD_HULL             (static opaque hull, weighted normals, COLOR_0)
        ├── RIMWARD_EMISSIVE         (static HDR glowing windows/lamps/rims, COLOR_0)
        ├── RIMWARD_GLAZE            (optional reflective glass/greenhouses, COLOR_0)
        ├── RIMWARD_FIELD            (optional additive energy field)
        ├── RIMWARD_BEACON           (Empty at beacon anchor)
        └── RIMWARD_SHUTTER_GROUP    (Empty at origin — spun around Z by gate.js)
              ├── RIMWARD_SHUTTER_HULL
              ├── RIMWARD_SHUTTER_EMISSIVE
              └── RIMWARD_SHUTTER_FIELD (optional)

Usage:
  "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b ^
    -P scripts/build-gate-assets.py -- veridian freehold
"""
from pathlib import Path
import sys
import math
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ship_skins import SKINS
from gate_builders import GATE_BUILDERS, ALL_FACTIONS

ROOT = Path.cwd()
SOURCE_ROOT = ROOT / 'assets-source' / 'gates'
DELIVERY_ROOT = ROOT / 'public' / 'assets' / 'gates'

LOD_FEATURES = {'lod0': 3, 'lod1': 2, 'lod2': 1}
MAX_EXTENT_XY = 58.0
MAX_EXTENT_Z = 16.5


def rgba(hex_value, alpha=1.0):
    hex_value = hex_value.lstrip('#')
    return tuple(int(hex_value[i:i + 2], 16) / 255.0 for i in (0, 2, 4)) + (alpha,)


def _srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def clear_scene():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.materials, bpy.data.meshes, bpy.data.curves, bpy.data.cameras, bpy.data.lights):
        for data in list(datablocks):
            datablocks.remove(data)
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)


def make_material(name, color, metallic, roughness, emission=False,
                  use_vertex_color=True, emission_strength=2.4):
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


def assign_vc(obj, color_srgb):
    mesh = obj.data
    mesh.update()
    attr = mesh.color_attributes.get('Col')
    if attr is None:
        attr = mesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='CORNER')
    c = (_srgb_to_linear(color_srgb[0]),
         _srgb_to_linear(color_srgb[1]),
         _srgb_to_linear(color_srgb[2]),
         1.0)
    n = len(mesh.loops)
    attr.data.foreach_set('color', c * n)
    mesh.color_attributes.active_color = attr


def paint_gate_parts(parts, skin, is_glow=False):
    base_col = rgba(skin['base'])
    panel_col = rgba(skin['panel'])
    accent_col = rgba(skin['accent'])
    emissive_col = rgba(skin['emissive'])
    recess_col = tuple(min(1.0, max(0.0, base_col[i] * 0.62)) for i in range(3)) + (1.0,)
    trim_col = tuple(min(1.0, max(0.0, panel_col[i] * 1.12)) for i in range(3)) + (1.0,)

    for obj in parts:
        if obj.data.color_attributes.get('Col') is not None:
            continue
        explicit = obj.get('part_col')
        if explicit is not None:
            assign_vc(obj, rgba(explicit))
            continue
        if is_glow:
            assign_vc(obj, emissive_col)
            continue
        role = obj.get('skin_role', 'hull')
        if role == 'armour':
            assign_vc(obj, panel_col)
        elif role == 'accent':
            assign_vc(obj, accent_col)
        elif role == 'recess':
            assign_vc(obj, recess_col)
        elif role == 'trim':
            assign_vc(obj, trim_col)
        else:
            assign_vc(obj, base_col)


def join_parts(parts, name, parent, weighted_normals=False, smooth_angle=None):
    if not parts:
        return None
    bpy.ops.object.select_all(action='DESELECT')
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    merged = bpy.context.object
    merged.name = name
    parent_inv = parent.matrix_world.inverted()
    local_mat = parent_inv @ merged.matrix_world
    merged.data.transform(local_mat)
    merged.parent = parent
    merged.matrix_parent_inverse.identity()
    merged.matrix_basis.identity()
    if weighted_normals:
        bpy.ops.object.select_all(action='DESELECT')
        merged.select_set(True)
        bpy.context.view_layer.objects.active = merged
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38.0))
        wn = merged.modifiers.new('Rimward_WeightedNormal', 'WEIGHTED_NORMAL')
        wn.keep_sharp = True
        bpy.ops.object.modifier_apply(modifier=wn.name)
    elif smooth_angle is not None:
        bpy.ops.object.select_all(action='DESELECT')
        merged.select_set(True)
        bpy.context.view_layer.objects.active = merged
        bpy.ops.object.shade_smooth_by_angle(angle=smooth_angle)
    return merged


def envelope_and_bore_check(faction, lod, meshes, hull_meshes):
    """Fail loudly if any gate breaches envelope bounds or blocks the fly-through bore."""
    bpy.context.view_layer.update()
    lo = Vector((math.inf, math.inf, math.inf))
    hi = Vector((-math.inf, -math.inf, -math.inf))
    min_bore_r = math.inf
    for obj in meshes:
        if obj is None:
            continue
        mw = obj.matrix_world
        is_solid = obj in hull_meshes
        for v in obj.data.vertices:
            p = mw @ v.co
            tx, ty, tz = p.x, p.z, -p.y
            lo.x = min(lo.x, tx)
            lo.y = min(lo.y, ty)
            lo.z = min(lo.z, tz)
            hi.x = max(hi.x, tx)
            hi.y = max(hi.y, ty)
            hi.z = max(hi.z, tz)
            if is_solid:
                r = math.hypot(tx, ty)
                if r < min_bore_r:
                    min_bore_r = r
    max_xy = max(abs(lo.x), abs(hi.x), abs(lo.y), abs(hi.y))
    max_z = max(abs(lo.z), abs(hi.z))
    print(
        f'  [{faction}/{lod}] bounds: x[{lo.x:.1f},{hi.x:.1f}] y[{lo.y:.1f},{hi.y:.1f}] '
        f'z[{lo.z:.1f},{hi.z:.1f}] min_bore_r={min_bore_r:.2f}',
        flush=True,
    )
    if max_xy > MAX_EXTENT_XY or max_z > MAX_EXTENT_Z:
        raise RuntimeError(
            f'{faction}/{lod} exceeds gate envelope! '
            f'max_xy={max_xy:.2f} (<= {MAX_EXTENT_XY}), max_z={max_z:.2f} (<= {MAX_EXTENT_Z})'
        )
    bore_floor = 22.5 if faction == 'gilded' else 25.0
    if faction != 'unknowables' and min_bore_r < bore_floor:
        raise RuntimeError(
            f'{faction}/{lod} solid hull encroaches bore! min_bore_r={min_bore_r:.2f} (< {bore_floor})'
        )


def build_gate(faction, lod):
    clear_scene()
    skin = SKINS[faction]
    builder = GATE_BUILDERS[faction]
    detail = LOD_FEATURES[lod]

    skin_rough = skin.get('roughness', (0.48, 0.55, 0.55))
    is_organic = faction == 'beautiful'
    is_field = faction == 'unknowables'
    hull_mat = make_material(
        'RIMWARD_HULL', rgba(skin['base']),
        0.10 if (is_organic or is_field) else 0.58,
        skin_rough[0], emission=False, use_vertex_color=True,
    )
    emissive_mat = make_material(
        'RIMWARD_EMISSIVE', rgba(skin['emissive']),
        0.0, 0.30, emission=True, use_vertex_color=True,
        emission_strength=skin.get('emissive_strength', 2.4),
    )
    glaze_mat = make_material(
        'RIMWARD_GLAZE', rgba(skin['emissive']),
        0.18, 0.14, emission=True, use_vertex_color=True,
        emission_strength=0.95,
    )
    field_mat = make_material(
        'RIMWARD_FIELD', rgba(skin['emissive'], 0.75),
        0.0, 0.16, emission=True, use_vertex_color=True,
        emission_strength=skin.get('emissive_strength', 2.6),
    )

    root = bpy.data.objects.new('RIMWARD_GATE_ROOT', None)
    bpy.context.collection.objects.link(root)
    root.scale = (1, 1, 1)

    buckets = {
        'hull': [],
        'emissive': [],
        'glaze': [],
        'field': [],
        'shutter_hull': [],
        'shutter_emissive': [],
        'shutter_field': [],
    }
    mats = {
        'hull': hull_mat,
        'emissive': emissive_mat,
        'glaze': glaze_mat,
        'field': field_mat,
    }

    meta = builder.build(buckets, mats, detail) or {}
    beacon_pos = meta.get('beacon_pos', (0.0, 36.0, 0.0))

    paint_gate_parts(buckets['hull'], skin, is_glow=False)
    paint_gate_parts(buckets['emissive'], skin, is_glow=True)
    paint_gate_parts(buckets['glaze'], skin, is_glow=True)
    paint_gate_parts(buckets['field'], skin, is_glow=True)
    paint_gate_parts(buckets['shutter_hull'], skin, is_glow=False)
    paint_gate_parts(buckets['shutter_emissive'], skin, is_glow=True)
    paint_gate_parts(buckets['shutter_field'], skin, is_glow=True)

    shutter_group = bpy.data.objects.new('RIMWARD_SHUTTER_GROUP', None)
    bpy.context.collection.objects.link(shutter_group)
    shutter_group.location = (0.0, 0.0, 0.0)
    shutter_group.parent = root

    beacon = bpy.data.objects.new('RIMWARD_BEACON', None)
    bpy.context.collection.objects.link(beacon)
    bx, by, bz = beacon_pos
    beacon.location = (float(bx), float(-bz), float(by))
    beacon.parent = root

    use_wn = not (is_organic or is_field)
    org_smooth = math.radians(68.0) if is_organic else None
    bpy.context.view_layer.update()

    m_hull = join_parts(buckets['hull'], 'RIMWARD_HULL', root, weighted_normals=use_wn, smooth_angle=org_smooth)
    m_emis = join_parts(buckets['emissive'], 'RIMWARD_EMISSIVE', root, weighted_normals=False, smooth_angle=org_smooth)
    m_glaze = join_parts(buckets['glaze'], 'RIMWARD_GLAZE', root, weighted_normals=False, smooth_angle=org_smooth)
    m_field = join_parts(buckets['field'], 'RIMWARD_FIELD', root, weighted_normals=False)
    m_sh_hull = join_parts(buckets['shutter_hull'], 'RIMWARD_SHUTTER_HULL', shutter_group, weighted_normals=use_wn, smooth_angle=org_smooth)
    m_sh_emis = join_parts(buckets['shutter_emissive'], 'RIMWARD_SHUTTER_EMISSIVE', shutter_group, weighted_normals=False, smooth_angle=org_smooth)
    m_sh_field = join_parts(buckets['shutter_field'], 'RIMWARD_SHUTTER_FIELD', shutter_group, weighted_normals=False)

    merged_meshes = [m_hull, m_emis, m_glaze, m_field, m_sh_hull, m_sh_emis, m_sh_field]
    solid_meshes = {m for m in (m_hull, m_sh_hull) if m is not None}
    envelope_and_bore_check(faction, lod, merged_meshes, solid_meshes)

    tris = sum(len(m.data.polygons) for m in merged_meshes if m is not None)
    verts = sum(len(m.data.vertices) for m in merged_meshes if m is not None)
    print(f'  [{faction}/{lod}] verts={verts} polys={tris}', flush=True)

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
        return list(ALL_FACTIONS)
    argv = argv[argv.index('--') + 1:]
    factions = [a for a in argv if not a.startswith('-')]
    if not factions:
        return list(ALL_FACTIONS)
    unknown = [f for f in factions if f not in GATE_BUILDERS]
    if unknown:
        raise SystemExit(f'unknown gate target(s): {", ".join(unknown)}')
    return factions


if __name__ == '__main__':
    targets = parse_targets(sys.argv[1:])
    for faction in targets:
        if faction == 'hollow':
            print('Skipping Hollow Reach. Use export-hollow.py and build-hollow-places.mjs.')
            continue
        if faction == 'independent':
            # Its editable Blender scene is now the source of truth.
            print('Skipping Independent. Use export-independent.py and build-independent-places.mjs.')
            continue
        for lod in ('lod0', 'lod1', 'lod2'):
            build_gate(faction, lod)
            out_glb = DELIVERY_ROOT / faction / f'{lod}.glb'
            export_glb(out_glb)
            print(f'exported {out_glb.relative_to(ROOT)}', flush=True)
            if lod == 'lod0':
                src_blend = SOURCE_ROOT / f'{faction}.blend'
                src_blend.parent.mkdir(parents=True, exist_ok=True)
                bpy.ops.wm.save_as_mainfile(filepath=str(src_blend), check_existing=False)
                print(f'saved {src_blend.relative_to(ROOT)}', flush=True)
