"""Build RIMWARD faction station .blend source files and GLB LOD assets.

Mirrors scripts/build-ship-assets.py for orbital stations:
  - Builds in Blender 5.2 background mode.
  - Emits one .blend source (assets-source/stations/<faction>.blend) and
    three LOD GLBs (public/assets/stations/<faction>/lod{0,1,2}.glb).
  - Preserves exact node hierarchy for runtime PBR/IBL, HDR bloom, and spinning ring:
      RIMWARD_STATION_ROOT (Empty at origin, scale 1)
        ├── RIMWARD_HULL          (static opaque hull, weighted normals, COLOR_0)
        ├── RIMWARD_EMISSIVE      (static glowing windows/bays/lamps, COLOR_0)
        ├── RIMWARD_GLAZE         (optional static reflective glass/greenhouse, COLOR_0)
        ├── RIMWARD_FIELD         (optional additive energy field — unknowables)
        ├── RIMWARD_BEACON        (Empty at (0, beacon_y, 0))
        └── RIMWARD_RING_GROUP    (Empty at (0, ring_y, 0) — spun by station.js)
              ├── RIMWARD_RING_HULL
              ├── RIMWARD_RING_EMISSIVE
              └── RIMWARD_RING_GLAZE (optional)

Usage:
  "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b ^
    -P scripts/build-station-assets.py -- veridian freehold
"""
from pathlib import Path
import sys
import math
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ship_skins import SKINS
from station_builders import STATION_BUILDERS, PILOT_FACTIONS

ROOT = Path.cwd()
SOURCE_ROOT = ROOT / 'assets-source' / 'stations'
DELIVERY_ROOT = ROOT / 'public' / 'assets' / 'stations'

LOD_FEATURES = {'lod0': 3, 'lod1': 2, 'lod2': 1}
MAX_RADIUS_XZ = 31.8
MIN_Y = -25.8
MAX_Y = 32.5
# Unified X4 mega-station envelope (scaled 8x at runtime -> ~1,340 u / ~4.9 km across)
MEGA_RADIUS_XZ = 84.0
MEGA_MIN_Y = -48.0
MEGA_MAX_Y = 54.0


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
    # Fast foreach_set (10x quicker than Python loop on dense stations)
    attr.data.foreach_set('color', c * n)
    mesh.color_attributes.active_color = attr


def paint_station_parts(parts, skin, is_glow=False):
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
    # Bake vertex positions into parent-local coordinates so every merged mesh
    # sits at local (0, 0, 0) with identity rotation/scale under its parent.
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


def clamp_envelope_check(faction, lod, meshes, mega=False):
    """Fail build loudly if any station mesh breaches the docking envelope."""
    bpy.context.view_layer.update()
    lo = Vector((math.inf, math.inf, math.inf))
    hi = Vector((-math.inf, -math.inf, -math.inf))
    for obj in meshes:
        if obj is None:
            continue
        mw = obj.matrix_world
        for v in obj.data.vertices:
            # Blender world -> Three.js Y-up: (x, z, -y)
            p = mw @ v.co
            tx, ty, tz = p.x, p.z, -p.y
            lo.x = min(lo.x, tx)
            lo.y = min(lo.y, ty)
            lo.z = min(lo.z, tz)
            hi.x = max(hi.x, tx)
            hi.y = max(hi.y, ty)
            hi.z = max(hi.z, tz)
    max_xz = max(abs(lo.x), abs(hi.x), abs(lo.z), abs(hi.z))
    lim_xz = MEGA_RADIUS_XZ if mega else MAX_RADIUS_XZ
    lim_y0 = MEGA_MIN_Y if mega else MIN_Y
    lim_y1 = MEGA_MAX_Y if mega else MAX_Y
    print(f'  [{faction}/{lod}] bounds: x[{lo.x:.2f},{hi.x:.2f}] y[{lo.y:.2f},{hi.y:.2f}] z[{lo.z:.2f},{hi.z:.2f}]', flush=True)
    if max_xz > lim_xz or lo.y < lim_y0 or hi.y > lim_y1:
        raise RuntimeError(
            f'{faction}/{lod} exceeds station envelope! '
            f'max_xz={max_xz:.2f} (<= {lim_xz}), y=[{lo.y:.2f},{hi.y:.2f}] (in [{lim_y0},{lim_y1}])'
        )


def build_station(faction, lod):
    clear_scene()
    skin = SKINS[faction]
    builder = STATION_BUILDERS[faction]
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

    root = bpy.data.objects.new('RIMWARD_STATION_ROOT', None)
    bpy.context.collection.objects.link(root)
    root.scale = (1, 1, 1)

    buckets = {
        'hull': [],
        'emissive': [],
        'glaze': [],
        'field': [],
        'ring_hull': [],
        'ring_emissive': [],
        'ring_glaze': [],
        'ring_field': [],
    }
    mats = {
        'hull': hull_mat,
        'emissive': emissive_mat,
        'glaze': glaze_mat,
        'field': field_mat,
    }

    meta = builder.build(buckets, mats, detail) or {}
    ring_y = float(meta.get('ring_y', 0.0))
    beacon_pos = meta.get('beacon_pos')
    if beacon_pos is not None:
        bx, by, bz = (float(beacon_pos[0]), float(beacon_pos[1]), float(beacon_pos[2]))
    else:
        bx, by, bz = (0.0, float(meta.get('beacon_y', 31.0)), 0.0)

    # Paint vertex colors before joining
    paint_station_parts(buckets['hull'], skin, is_glow=False)
    paint_station_parts(buckets['emissive'], skin, is_glow=True)
    paint_station_parts(buckets['glaze'], skin, is_glow=True)
    paint_station_parts(buckets['field'], skin, is_glow=True)
    paint_station_parts(buckets['ring_hull'], skin, is_glow=False)
    paint_station_parts(buckets['ring_emissive'], skin, is_glow=True)
    paint_station_parts(buckets['ring_glaze'], skin, is_glow=True)
    paint_station_parts(buckets['ring_field'], skin, is_glow=True)

    # Shift ring parts into ring_group local space (Blender Z = station Y)
    ring_group = bpy.data.objects.new('RIMWARD_RING_GROUP', None)
    bpy.context.collection.objects.link(ring_group)
    ring_group.location = (0.0, 0.0, ring_y)
    ring_group.parent = root
    for bucket_name in ('ring_hull', 'ring_emissive', 'ring_glaze', 'ring_field'):
        for obj in buckets[bucket_name]:
            obj.location.z += ring_y

    beacon = bpy.data.objects.new('RIMWARD_BEACON', None)
    bpy.context.collection.objects.link(beacon)
    # Station Three.js Y-up (bx, by, bz) -> Blender Z-up (bx, -bz, by)
    beacon.location = (bx, -bz, by)
    beacon.parent = root

    use_wn = not (is_organic or is_field)
    org_smooth = math.radians(68.0) if is_organic else None
    bpy.context.view_layer.update()

    merged_meshes = []
    merged_meshes.append(join_parts(buckets['hull'], 'RIMWARD_HULL', root, weighted_normals=use_wn, smooth_angle=org_smooth))
    merged_meshes.append(join_parts(buckets['emissive'], 'RIMWARD_EMISSIVE', root, weighted_normals=False, smooth_angle=org_smooth))
    merged_meshes.append(join_parts(buckets['glaze'], 'RIMWARD_GLAZE', root, weighted_normals=False, smooth_angle=org_smooth))
    merged_meshes.append(join_parts(buckets['field'], 'RIMWARD_FIELD', root, weighted_normals=False))
    merged_meshes.append(join_parts(buckets['ring_hull'], 'RIMWARD_RING_HULL', ring_group, weighted_normals=use_wn, smooth_angle=org_smooth))
    merged_meshes.append(join_parts(buckets['ring_emissive'], 'RIMWARD_RING_EMISSIVE', ring_group, weighted_normals=False, smooth_angle=org_smooth))
    merged_meshes.append(join_parts(buckets['ring_glaze'], 'RIMWARD_RING_GLAZE', ring_group, weighted_normals=False, smooth_angle=org_smooth))
    merged_meshes.append(join_parts(buckets['ring_field'], 'RIMWARD_RING_FIELD', ring_group, weighted_normals=False))

    clamp_envelope_check(faction, lod, merged_meshes, mega=bool(meta.get('mega', False)))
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
    if '--' in argv:
        argv = argv[argv.index('--') + 1:]
    factions = [a for a in argv if not a.startswith('-')]
    if not factions:
        return list(PILOT_FACTIONS)
    unknown = [f for f in factions if f not in STATION_BUILDERS]
    if unknown:
        raise SystemExit(f'unknown station target(s): {", ".join(unknown)}')
    return factions


if __name__ == '__main__':
    targets = parse_targets(sys.argv[1:])
    for faction in targets:
        for lod in ('lod0', 'lod1', 'lod2'):
            build_station(faction, lod)
            out_glb = DELIVERY_ROOT / faction / f'{lod}.glb'
            export_glb(out_glb)
            print(f'exported {out_glb.relative_to(ROOT)}', flush=True)
            if lod == 'lod0':
                src_blend = SOURCE_ROOT / f'{faction}.blend'
                src_blend.parent.mkdir(parents=True, exist_ok=True)
                bpy.ops.wm.save_as_mainfile(filepath=str(src_blend), check_existing=False)
                print(f'saved {src_blend.relative_to(ROOT)}', flush=True)
