"""Small modeller for metre-scale campus props. Coordinates here are Three.js
coordinates (+Y up, +Z forward). Objects in the blend use Blender's +Z up.
Each named part is one draw. UV stores roughness and metallic for painted props.
"""
import math
from math import cos, sin, pi, tau
from functools import lru_cache

import bpy
import bmesh
from mathutils import Vector, Matrix

STEEL = 0xABB5BB
IRON = 0x30383D
RUBBER = 0x202329
PAINT = 0xFFFFFF   # reserved for instance tint
CHROME = (.23, .82)
SATIN = (.39, .54)
MATTE = (.74, .02)
ENAMEL = (.31, .28)


def native(p):
    return p[0], -p[2], p[1]


def tone(color, k):
    return sum(max(0, min(255, round(((color >> i) & 255) * k))) << i for i in (0, 8, 16))


@lru_cache(maxsize=None)
def box_mesh(size, bevel, steps):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts[:])
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(size) * .46),
                        segments=steps, profile=.5, affect='EDGES')
    bm.verts.index_update()
    verts = [v.co.copy() for v in bm.verts]
    faces = [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    return verts, faces


class Model:
    def __init__(self, name):
        self.name = name
        self.points = []
        self.colors = []
        self.uv = []
        self.faces = []
        self.smooth = []

    def vert(self, p, color, finish=MATTE):
        self.points.append(native(p))
        self.colors.append(color)
        self.uv.append((finish[0], 1 - finish[1]))
        return len(self.points) - 1

    def face(self, indices, smooth=True):
        self.faces.append(indices)
        self.smooth.append(smooth)

    def join(self, ring_a, ring_b, smooth=True, loop=True):
        for i in range(len(ring_a) if loop else len(ring_a) - 1):
            j = (i + 1) % len(ring_a)
            self.face([ring_a[i], ring_a[j], ring_b[j], ring_b[i]], smooth)

    def box(self, center, size, color, bevel=0, finish=MATTE, rot=None, steps=2):
        pts, faces = box_mesh(tuple(size), bevel, steps)
        base = len(self.points)
        c = Vector(center)
        for v in pts:
            self.vert(c + (rot @ v if rot else v), color, finish)
        for face in faces:
            self.face([base+i for i in face], bool(bevel))

    def tube(self, points, radius, color, sides=8, finish=MATTE, caps=True, loop=False):
        path = [Vector(p) for p in points]
        last, first, axis = None, None, Vector((1, 0, 0))
        for i, p in enumerate(path):
            a = path[i-1] if i or loop else p
            b = path[(i+1) % len(path)] if loop or i < len(path)-1 else p
            d = ((p-a).normalized() + (b-p).normalized()).normalized()
            if abs(axis.dot(d)) > .999:
                axis = d.orthogonal()
            v = d.cross(axis).normalized()
            axis = v.cross(d)
            r = radius[i] if isinstance(radius, (list, tuple)) else radius
            col = color[i] if isinstance(color, (list, tuple)) else color
            ring = [self.vert(p + (axis * cos(tau*j/sides) + v * sin(tau*j/sides)) * r,
                              col, finish) for j in range(sides)]
            if last:
                self.join(last, ring)
            else:
                first = ring
            last = ring
        if loop:
            self.join(last, first)
        elif caps:
            self.face(first[::-1], False)
            self.face(last, False)

    def rod(self, a, b, r, color, sides=8, finish=MATTE, caps=True):
        self.tube([a, b], r, color, sides, finish, caps)

    def loft(self, rings, color, sides=20, finish=MATTE, power=1, caps=True, axis=None):
        """Cross sections from bottom to top: x, y, z, radius x, radius z."""
        last = None
        def shape(v):
            return math.copysign(abs(v)**power, v)
        for i, (x, y, z, rx, rz) in enumerate(rings):
            col = color[i] if isinstance(color, (list, tuple)) else color
            row = []
            for j in range(sides):
                a = tau * j / sides
                p = Vector((x + rx*shape(cos(a)), y, z - rz*shape(sin(a))))
                row.append(self.vert(axis @ p if axis else p, col, finish))
            if last:
                self.join(last, row)
            elif caps:
                self.face(row[::-1], False)
            last = row
        if caps:
            self.face(last, False)

    def oval(self, center, radii, color, sides=12, rows=7, finish=MATTE, rot=None):
        rx, ry, rz = radii
        c = Vector(center)
        last = None
        for i in range(1, rows):
            a = pi*(i/rows-.5)
            ring = []
            for j in range(sides):
                b = tau*j/sides
                p = Vector((rx*cos(b)*cos(a), ry*sin(a), -rz*sin(b)*cos(a)))
                ring.append(self.vert(c+(rot @ p if rot else p), color, finish))
            if last:
                self.join(last, ring)
            else:
                first = ring
            last = ring
        for row, sign in [(first[::-1], -1), (last, 1)]:
            p = Vector((0, sign*ry, 0))
            tip = self.vert(c+(rot @ p if rot else p), color, finish)
            for i in range(sides):
                self.face([row[i-1], row[i], tip])

    def finish(self, section, pos=(0, 0, 0), weighted=False):
        data = bpy.data.meshes.new(self.name)
        data.from_pydata(self.points, [], self.faces)
        data.polygons.foreach_set('use_smooth', self.smooth)
        layer = data.color_attributes.new(name='Albedo', type='BYTE_COLOR', domain='POINT')
        for d, color in zip(layer.data, self.colors):
            d.color_srgb = tuple(((color >> i) & 255) / 255 for i in (16, 8, 0)) + (1,)
        data.color_attributes.active_color_index = 0
        uv = data.uv_layers.new(name='Surface')
        uv.data.foreach_set('uv', [v for loop in data.loops for v in self.uv[loop.vertex_index]])
        data.update()
        if data.validate():
            raise ValueError("Invalid geometry in " + self.name)
        obj = bpy.data.objects.new(self.name, data)
        collection = bpy.data.collections.get(section)
        if not collection:
            collection = bpy.data.collections.new(section)
            bpy.context.scene.collection.children.link(collection)
        collection.objects.link(obj)
        obj.location = native(pos)
        if weighted:
            mod = obj.modifiers.new("Broad edge highlights", "WEIGHTED_NORMAL")
            mod.keep_sharp = True
            mod.weight = 65
        return obj


def rot(angle, axis='X'):
    return Matrix.Rotation(angle, 3, axis)
