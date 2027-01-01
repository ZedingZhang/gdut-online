"""Regenerate the editable Blender library, or export its current state."""
import sys
from pathlib import Path

import bpy

HERE = Path(__file__).resolve().parent
LIBRARY = HERE.parents[1] / "art" / "campus.blend"
sys.path.insert(0, str(HERE))
args = sys.argv[sys.argv.index("--") + 1:]

if "--generate" in args:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'
    import landmarks
    import mobility
    import lakeside
    import arrivals
    import weather
    import traffic

    for module in (landmarks, mobility, lakeside, arrivals, weather, traffic):
        module.create()
    # Linked copies complete the gallery assemblies. Only the original parts
    # ship in the GLB. A linked copy shares its mesh when edited in Blender.
    def preview(name, delta=(0,0,0), mirror=False):
        source = bpy.data.objects[name]
        obj = source.copy()
        obj.name = name + " (preview)"
        obj.hide_render = True
        source.users_collection[0].objects.link(obj)
        obj.location = tuple(a+b for a,b in zip(source.location,delta))
        if mirror:
            obj.scale.x = -1
        return obj

    preview('CycleWheel',(0,-1.07,0))
    preview('CyclePedal',(-.28,0,-.34))
    preview('EgretWing',mirror=True)
    preview('CarWheel',(0,2.70,0))
    preview('CarWheel',(-1.59,0,0),True)
    preview('CarWheel',(-1.59,2.70,0),True)
    bpy.data.objects['TowBar'].scale.z = .315
    bpy.data.objects['Grip'].location.z = .921

    # Show vertex paint and bevels when the file is opened in Blender.
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            view = area.spaces.active
            view.region_3d.view_distance = 22
            view.region_3d.view_location = (0,0,2.1)
            shade = view.shading
            shade.color_type = 'VERTEX'
            shade.show_cavity = True
            shade.cavity_type = 'BOTH'
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(LIBRARY), compress=True)
else:
    bpy.ops.wm.open_mainfile(filepath=str(LIBRARY))

# The exhibition layout is only for Blender. The game positions each object
# by its local origin, including the wheel, pedal and handlebar pivots.
bpy.ops.object.select_all(action='DESELECT')
for obj in bpy.context.scene.objects:
    if obj.type == 'MESH' and not obj.hide_render:
        obj.location = (0, 0, 0)
        if obj.name == "TowBar":
            obj.scale.z = 1
        obj.select_set(True)
        if obj.data.color_attributes.active_color is None:
            raise ValueError(f"Missing vertex paint: {obj.name}")
bpy.context.view_layer.update()
status = bpy.ops.export_scene.gltf(
    filepath=args[0], export_format='GLB', use_selection=True, export_apply=True,
    export_yup=True, export_texcoords=True, export_normals=True,
    export_materials='NONE', export_vertex_color='ACTIVE',
    export_animations=False, export_cameras=False, export_lights=False,
)
if 'FINISHED' not in status:
    raise RuntimeError(status)
