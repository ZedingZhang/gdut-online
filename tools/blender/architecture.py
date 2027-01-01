"""Shared layout for the four architectural assemblies in campus.blend.

The editable mesh stays in metres. Place linked instances, reference solids and
section cameras around it to show the construction without paying for repeats
in the downloaded asset. The export script skips copies marked preview_only.
"""
from math import ceil
import bpy
from mathutils import Vector
from mesh import native

GATE = '10  工大广场 · Entrance'
LIBRARY = '11  图书馆 · Library'
TEACHING = '12  教学楼 · Academic'
DORM = '13  生活区 · Residence'
CENTERS = {GATE: (-65, 0, 68), LIBRARY: (58, 0, 68),
           TEACHING: (-60, 0, -68), DORM: (55, 0, -68)}
LAMP = (.32, 1.)  # the web material recognises this finish as a light diffuser


def locate(group, pos):
    return tuple(x+y for x, y in zip(CENTERS[group], pos))


def part(group, m, pos=(0, 0, 0), weighted=False, reference=False):
    obj = m.finish(group, locate(group, pos), weighted)
    if reference:
        obj["preview_only"] = True
    return obj


def copy_at(obj, pos, yaw=0, scale=(1, 1, 1), section=None):
    group = bpy.data.collections[section] if section else obj.users_collection[0]
    linked = obj.copy()
    linked.name = obj.name+' (preview)'
    linked["preview_only"] = True
    group.objects.link(linked)
    linked.location = native(locate(group.name, pos))
    linked.rotation_euler.z = yaw
    linked.scale = scale[0], scale[2], scale[1]
    return linked


def camera(group, eye, target, lens):
    data = bpy.data.cameras.new(group)
    obj = bpy.data.objects.new(group+' · Camera', data)
    bpy.data.collections[group].objects.link(obj)
    obj.location = native(locate(group, eye))
    obj.rotation_euler = (Vector(native(locate(group, target)))-obj.location).to_track_quat('-Z', 'Y').to_euler()
    data.lens = lens
    data.display_size = 1.5
    return obj


def flight(m, x, start, width, length, library=False):
    """Dimensioned front stair for the studio. Game treads follow stairRuns."""
    runs, landing = ((13,13), 3.4) if library else ((8,9,8), 2.6)
    steps = sum(runs)
    pitch = (length-(len(runs)-1)*landing)/steps
    path = [(4.2,start)]
    z, n = start, 0
    for k, count in enumerate(runs):
        if k:
            h = 4.2*(1-n/steps)
            m.box((x,h/2,z+landing/2),(width,h,landing),0xB7B3AE)
            z += landing
            path.append((h,z))
        for j in range(count):
            h = 4.2*(1-n/steps)
            m.box((x,h/2,z+pitch/2),(width,h,pitch),0xB5B1AE)
            m.box((x,h-.028,z+pitch),(width,.062,.029),0xDAD7CA)
            z += pitch
            n += 1
        path.append((4.2*(1-n/steps),z))
    for dx in (.17-width/2, .0, width/2-.17):
        for h in (.28,.536,.789,1.048):
            m.tube([(x+dx,b+h,a) for b,a in path], .043 if h>1 else .033,0xF2F0EC,6)
        for (y0,z0),(y1,z1) in zip(path,path[1:]):
            count = ceil((z1-z0)/2.36)
            for k in range(count):
                y = y0+(y1-y0)*k/count
                a = z0+(z1-z0)*k/count
                m.rod((x+dx,y,a),(x+dx,y+1.06,a),.044,0xE7E5DA,7)
        m.rod((x+dx,0,z),(x+dx,1.06,z),.044,0xE7E5DA,7)
