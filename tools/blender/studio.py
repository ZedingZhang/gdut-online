"""Inspection scenes share meshes with the export collection.

The game supplies its own glass, sunlight, planted slopes and crowds. These
studio scenes make the component geometry legible without running Three.js.
"""
from math import radians

import bpy
from mathutils import Vector
from architecture import CENTERS, locate
from mesh import native


def tint(obj, rgb):
    obj.color = tuple((((rgb >> i) & 255)/255)**2.2 for i in (16, 8, 0)) + (1,)
    return obj


def paint_material(stone=False):
    material = bpy.data.materials.new('花岗岩 · Granite' if stone else '顶点漆 · Albedo')
    material.use_nodes = True
    nodes = material.node_tree.nodes
    link = material.node_tree.links.new
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    v = nodes.new('ShaderNodeVertexColor')
    v.layer_name = 'Albedo'
    v.location = -990, 630
    obj = nodes.new('ShaderNodeObjectInfo')
    obj.location = -760, 180
    mix = nodes.new('ShaderNodeMixRGB')
    mix.location = -420, 350
    link(v.outputs['Color'], mix.inputs[1])
    if stone:
        mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1
        mix.inputs[2].default_value = (.701, .465, .265, 1)
        shader.inputs['Roughness'].default_value = .76
    else:
        link(obj.outputs['Color'], mix.inputs[2])
        mask = nodes.new('ShaderNodeMath')
        mask.operation = 'GREATER_THAN'
        mask.location = -730, 615
        mask.inputs[1].default_value = .998
        link(v.outputs['Color'], mask.inputs[0])
        link(mask.outputs[0], mix.inputs[0])
        uv = nodes.new('ShaderNodeUVMap')
        uv.uv_map = 'Surface'
        uv.location = -930, -100
        xy = nodes.new('ShaderNodeSeparateXYZ')
        xy.location = -660, -100
        link(uv.outputs[0],xy.inputs[0])
        metal = nodes.new('ShaderNodeMath')
        metal.operation = 'MULTIPLY_ADD'
        metal.location = -435, -120
        metal.inputs[1].default_value = -1
        metal.inputs[2].default_value = 1
        link(xy.outputs[0],shader.inputs['Roughness'])
        link(xy.outputs[1],metal.inputs[0])
        # The reserved 1.0 metalness marks diffusers in the web shader.
        mask_lamp = nodes.new('ShaderNodeMath')
        mask_lamp.operation = 'LESS_THAN'
        mask_lamp.location = -430, -326
        mask_lamp.inputs[1].default_value = .015
        link(xy.outputs[1],mask_lamp.inputs[0])
        base_metal = nodes.new('ShaderNodeMath')
        base_metal.operation = 'SUBTRACT'
        base_metal.location = -201, -120
        link(metal.outputs[0],base_metal.inputs[0])
        link(mask_lamp.outputs[0],base_metal.inputs[1])
        link(base_metal.outputs[0],shader.inputs['Metallic'])
        link(mix.outputs[0],shader.inputs['Emission Color'])
        link(mask_lamp.outputs[0],shader.inputs['Emission Strength'])
    coordinates = nodes.new('ShaderNodeNewGeometry')
    coordinates.location = -1330, 1040
    grain = nodes.new('ShaderNodeTexNoise')
    grain.location = -1080, 1040
    grain.inputs['Scale'].default_value = 4.6 if stone else 1.3
    grain.inputs['Detail'].default_value = 6.5
    grain.inputs['Roughness'].default_value = .75
    link(coordinates.outputs['Position'],grain.inputs['Vector'])
    shade = nodes.new('ShaderNodeMath')
    shade.operation = 'MULTIPLY_ADD'
    shade.location = -740, 970
    shade.inputs[1].default_value = 1.58 if stone else .42
    shade.inputs[2].default_value = .21 if stone else .79
    link(grain.outputs['Fac'],shade.inputs[0])
    grain_color = nodes.new('ShaderNodeMixRGB')
    grain_color.blend_type = 'MULTIPLY'
    grain_color.location = -160, 560
    grain_color.inputs[0].default_value = 1.
    link(shade.outputs[0],grain_color.inputs[2])
    link(mix.outputs[0],grain_color.inputs[1])
    link(grain_color.outputs[0],shader.inputs['Base Color'])
    if stone:
        rough = nodes.new('ShaderNodeBump')
        rough.location = -400, 930
        rough.inputs['Strength'].default_value = .3
        rough.inputs['Distance'].default_value = .035
        link(grain.outputs[0],rough.inputs['Height'])
        link(rough.outputs[0],shader.inputs['Normal'])
    return material


def stage(scene, centre, camera):
    scene.camera = camera
    scene.unit_settings.system = 'METRIC'
    scene.render.engine = 'CYCLES'
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 1000
    scene.render.resolution_percentage = 100
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.world = bpy.data.worlds.new(scene.name)
    scene.world.use_nodes = True
    nodes,link = scene.world.node_tree.nodes,scene.world.node_tree.links.new
    bg = nodes['Background']
    bg.inputs[1].default_value = .92
    sky = nodes.new('ShaderNodeTexCoord')
    sky.location = -1100, 320
    direction = nodes.new('ShaderNodeSeparateXYZ')
    direction.location = -884, 320
    elevation = nodes.new('ShaderNodeMath')
    elevation.location = -677, 320
    elevation.operation = 'ABSOLUTE'
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.location = -465, 320
    ramp.color_ramp.elements[0].color = (.91, .963, 1., 1.)
    ramp.color_ramp.elements[1].color = (.265, .512, .855, 1.)
    ramp.color_ramp.elements[1].position = .56
    link(sky.outputs['Generated'],direction.inputs[0])
    link(direction.outputs[2],elevation.inputs[0])
    link(elevation.outputs[0],ramp.inputs[0])
    link(ramp.outputs[0],bg.inputs[0])
    studio = bpy.data.collections.new(scene.name[:2]+' · Studio')
    scene.collection.children.link(studio)
    sun = bpy.data.lights.new(scene.name, 'SUN')
    sun.energy = 3.3
    sun.angle = radians(3.4)
    sun.color = (1., .901, .778)
    lamp = bpy.data.objects.new('阳光 · '+scene.name, sun)
    studio.objects.link(lamp)
    x,y,_ = centre
    lamp.location = x,y,64
    to_cam = camera.location-Vector(centre)
    lamp.rotation_euler = Vector((-.62*to_cam.x+.84*to_cam.y,
                                  -.62*to_cam.y-.84*to_cam.x, -to_cam.length*.96)).to_track_quat('-Z','Y').to_euler()
    floor = bpy.data.meshes.new(scene.name+' · Ground')
    floor.from_pydata([(-1600,-1600,0), (1600,-1600,0), (1600,1600,0), (-1600,1600,0)], [], [(0,1,2,3)])
    matte = bpy.data.materials.get('展台 · Matte') or bpy.data.materials.new('展台 · Matte')
    matte.diffuse_color = (.62,.65,.67,1.)
    matte.roughness = .9
    floor.materials.append(matte)
    deck = bpy.data.objects.new('地面 · '+scene.name, floor)
    studio.objects.link(deck)
    deck.location = x,y,-.029
    deck['preview_only'] = True
    studio.hide_select = True
    deck.display_type = 'WIRE'


def arrange():
    scene = bpy.context.scene
    scene.name = '00  校园模型库 · Campus'
    scene['model_collection'] = True
    paint, granite = paint_material(), paint_material(True)
    for mesh in bpy.data.meshes:
        if mesh.color_attributes.get('Albedo'):
            mesh.materials.append(granite if mesh.name == 'Granite' else paint)
    # One separate scene per landmark. A change to a source mesh immediately
    # propagates to its repeated bays and to the complete model collection.
    for name in CENTERS:
        collection = bpy.data.collections[name]
        view = bpy.data.scenes.new(name)
        view.collection.children.link(collection)
        camera = next(obj for obj in collection.objects if obj.type == 'CAMERA')
        stage(view, native(locate(name,(0,0,0))), camera)
    lens = bpy.data.cameras.new('总览 · Overview')
    lens.type = 'ORTHO'
    lens.ortho_scale = 343
    lens.clip_end = 1200
    camera = bpy.data.objects.new('总览 · Overview', lens)
    scene.collection.objects.link(camera)
    centre = Vector((0,-13,9))
    camera.location = centre + Vector((87,-305,285))
    camera.rotation_euler = (centre-camera.location).to_track_quat('-Z','Y').to_euler()
    stage(scene,(0,0,0),camera)
    bpy.context.view_layer.update()
    for area in bpy.context.screen.areas:
        if area.type != 'VIEW_3D':
            continue
        view = area.spaces.active
        view.overlay.show_extras = False
        view.overlay.show_floor = False
        view.overlay.show_axis_x = view.overlay.show_axis_y = False
        view.overlay.show_cursor = False
        view.region_3d.view_perspective = 'ORTHO'
        view.region_3d.view_distance = 204
        view.region_3d.view_location = centre
        view.region_3d.view_rotation = camera.rotation_euler.to_quaternion()
        shade = view.shading
        shade.color_type = 'VERTEX'
        shade.show_cavity = True
        shade.cavity_type = 'BOTH'
        shade.show_shadows = True
