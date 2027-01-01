"""工大广场. Granite drum piers and the open steel lattice over the axis."""
from math import sin, cos, tau, atan2, hypot, ceil
from pathlib import Path
import json
from mathutils.bvhtree import BVHTree
from random import Random
import bpy
from mathutils import Vector
from mesh import Model, SATIN, MATTE, IRON, tone, rot
from architecture import GATE, LAMP, part, camera, copy_at, flight

BAY, TOP = 8.4, 32.8
WHITE = 0xE5E8E8
SHADOW = 0x909598
ALLOY = (.45, .28)


def roof():
    # At grid level, top flanges intersect, whereas the deeper webs stop
    # against one another. The inner beams terminate at the two light wells.
    m = Model('PorticoGrid')
    rng = Random(53)

    def beam(x, z, length, along_x, depth, width, cap=False):
        def profile(y, h, w, color):
            dims = (length, h, w) if along_x else (w, h, length)
            m.box((x, y, z), dims, color, finish=ALLOY)
        bottom = .97-depth
        profile(.935, .07, width, WHITE)
        profile(bottom+.039, .078, width, 0xD3D8D8)
        profile((bottom+.97)/2, depth-.137, width*(.83 if cap else .34),
                tone(0xD4DCE0, rng.uniform(.935, 1.02)))

    def guard(x, z, length, along_x):
        for i in range(4):
            y = 1.17+i*.247
            dims = (length, .078, .085) if along_x else (.085, .078, length)
            m.box((x, y, z), dims, WHITE, finish=ALLOY)
        count = round(length/2.8)
        for i in range(count+1):
            t = length*(i/count-.5)
            u, v = (x+t, z) if along_x else (x, z+t)
            m.box((u, 1.44, v), (.077, 1., .084), 0xCBD1D1, finish=ALLOY)
            m.box((u, 1.017, v), (.221, .094, .177), SHADOW, finish=SATIN)

    for j in (-5, -4, -2, -1, 0, 1, 2, 3, 4):
        boundary = j in (-5, -4, -2, 0, 1, 4)
        beam(0, j*BAY, 10*BAY, True, 1.15 if boundary else .85,
             .64 if boundary else .42, boundary)
        if boundary:
            guard(0, j*BAY, 10*BAY, True)

    for i in range(-20, 21):
        x = i*BAY/4
        main = i % 4 == 0
        rim = abs(i) == 20
        if rim:
            guard(x, -.5*BAY, 9*BAY, False)
        # Keep the middle six bays open. A few lateral chords support the
        # perimeter above the two side galleries, including the column heads.
        spans = [(-5, 4)] if abs(i) >= 12 else [(-5, -4), (-2, 0), (1, 4)]
        for a, b in spans:
            beam(x, (a+b)*BAY/2, (b-a)*BAY-.083, False,
                 1.09 if main else .71, .66 if rim else .55 if main else .253, rim)
        for j in (-5, -4, -2, 0, 1, 4):
            # Edge clips and darker gussets; avoid placing a web across either opening.
            dz = -.33 if j in (-4, 0, 4) else .33
            m.box((x, .521, j*BAY+dz), (.35 if main else .165, .65, .079),
                  0x989994, finish=SATIN)
            if main:
                m.box((x, -.135, j*BAY), (.7, .125, .74), 0xB3B7B9, finish=ALLOY)
            if rng.random() < .47:
                m.box((x-.062, .32, j*BAY+dz), (.04, .41, .09), 0x976B47, finish=MATTE)
    part(GATE, m, (0, TOP, 0))


def pier():
    m = Model('PorticoPier')
    rng = Random(33)
    # Twelve panels around each shaft. Dark bed joints are on the inner
    # radius, keeping the final silhouette continuous at grazing angles.
    m.rod((0,0,0),(0,29.86,0),.716,0x80766E,36)
    y0 = 4.43
    for course in range(18):
        h = (29.68-y0)/18
        floor = y0+course*h
        for i in range(12):
            color = tone(0xCDC1B5, rng.uniform(.93, 1.026))
            prev = None
            for y, r, k in [(floor, .736, .72), (floor+.042, .75, .95),
                            (floor+h-.058, .75, 1), (floor+h-.024, .735, .77)]:
                ring = []
                for j in range(4):
                    a = tau/12*(i+.009+j*.982/3)
                    ring.append(m.vert((r*cos(a), y, -r*sin(a)), tone(color,k), (.56,.04)))
                if prev:
                    m.join(prev, ring, loop=False)
                prev = ring
    for i in range(2, 18, 2):
        y = y0+i*(29.68-y0)/18
        m.rod((0,y-.032,0),(0,y+.019,0),.762,0x665D57,36,SATIN)
    # A narrow exposed core rises from the tiled collar into the bearing plate.
    m.loft([(0,h,0,r,r) for h,r in [(0,.82),(.2,.82),(.32,.75),(4.2,.75),
            (4.217,.811),(4.39,.811),(4.445,.745)]],
           [IRON, SHADOW, 0xBEB1A1, 0xBDAF9E, 0x8B7B69, 0xA3988B, 0xE1DACE], 36)
    m.loft([(0,h,0,r,r) for h,r in [(29.62,.756),(29.74,.756),(29.8,.587),
            (32.29,.587),(32.39,.658),(32.56,.685)]],
           [0xA18B75,0xC8BEB5,0x897665,0x877865,0x7F766D,0x5C5854], 32, ALLOY)
    m.box((0,32.57,0),(1.52,.184,1.52),SHADOW,.019,SATIN,steps=1)
    for i in range(8):
        a = tau*i/8
        m.box((.625*sin(a),32.34,.625*cos(a)),(.064,.29,.299),
              0xA9A59F,finish=SATIN,rot=rot(a,'Y'))
        m.rod((.647*cos(a),29.726,.647*sin(a)),(.647*cos(a),29.81,.647*sin(a)),
              .039,0x938F87,6,SATIN)
    # Shared local origin, matching the collision centres in landmarks.ts.
    columns = [(i*BAY,0,j*BAY) for i in (-4,-3,-2,2,3,4)
               for j in ((-4,-2,0,1,3) if abs(i)==3 else (0,1,3))]
    obj = part(GATE,m,columns[0])
    for p in columns[1:]:
        copy_at(obj,p)


def projectors():
    # Pivoting fins, U bracket, gasket and the amber diffuser. Local +Z aims
    # into the face of the stone. Insets stay low enough to step over.
    m = Model('FloodHead')
    m.box((0,.072,0),(.371,.053,.29),0x696360,.014,SATIN)
    for s in (-1,1):
        m.box((s*.146,.142,0),(.021,.177,.075),IRON,.004,SATIN)
        m.rod((s*.127,.2,0),(s*.179,.2,0),.023,0xADA89D,6,SATIN)
    tilt = rot(-.74)
    def plate(y,z,size,color,finish=SATIN,b=0):
        p = tilt @ Vector((0,y,z))
        m.box((0,.2+p.y,p.z),size,color,b,finish,tilt,1)
    plate(0,0,(.269,.195,.105),IRON,b=.016)
    plate(0,.052,(.248,.185,.028),0x918C7F,b=.008)
    plate(0,.072,(.217,.154,.017),0xFFF0CD,LAMP,.004)
    for j in range(7):
        plate(.023*(j-3),-.061,(.205,.009,.037),0x4B4B46)
    lamp = part(GATE,m,(19.23,0,61.73))
    lamp.rotation_euler.z = lamp['assembly_yaw'] = atan2(-2.63,-1.73)
    for i,j in ((-1,1),(1,-1),(-1,-1)):
        copy_at(lamp,(16.6+i*2.63,0,60+j*1.73),atan2(-i*2.63,-j*1.73))


def inscription(stone):
    """Place a thin preview of the actual six brush paths on the relief.

    The browser engraves these same strokes in the stone normal map. Shrinkwrap
    a ribbon for the Blender camera without shipping another copy in the GLB.
    """
    brush = Path(__file__).resolve().parents[2]/'src'/'engine'/'stoneBrush.json'
    data = json.loads(brush.read_text(encoding='utf-8-sig'))
    geom = stone.data
    tree = BVHTree.FromPolygons([v.co for v in geom.vertices], [p.vertices[:] for p in geom.polygons])
    m = Model('广东工业大学 · 刻字预览')
    for i, lines in enumerate(data['strokes']):
        def vertex(u, v):
            px = 512+data['offset'][i][0]+.859*(u-50)-.043*(v-50)
            py = 217+111*i+data['offset'][i][1]-.038*(u-50)+1.074*(v-50)
            x = (px/1024-.5)/.123
            h = (1-py/1024-.023)*6.1/.95
            p = tree.ray_cast((x,-3.,h),(0,1,0))[0]
            return m.vert((x,h,-p.y+.009),0x981F23)
        for path in lines:
            old = None
            for a,b in zip(path,path[1:]):
                dx,dy,dw = (k-j for j,k in zip(a,b))
                length = hypot(dx,dy)
                n = max(1,ceil(length/3))
                for j in range(n+1):
                    t = j/n
                    w = (a[2]+t*dw)*.49/length
                    u,v = a[0]+dx*t,a[1]+dy*t
                    row = [vertex(u-dy*w,v+dx*w),vertex(u+dy*w,v-dx*w)]
                    if old:
                        m.join(old,row,False,False)
                    old = row
    part(GATE,m,(16.6,0,60),reference=True)


def create():
    roof()
    pier()
    projectors()
    stone = copy_at(bpy.data.objects['Granite'], (16.6,0,60), section=GATE)
    inscription(stone)
    # Scale references for the platform and stair alignments. The game uses
    # the corners from the map, including their skew, and computes each tread.
    m = Model('工大广场 · 4.2m datum')
    m.box((0,2.095,-1.63),(85,4.19,56.68),0xBEBAB2)
    for x, width, length in [(-32.6,13.8,27.91),(.92,15.2,25.56),(33,13.8,21.26)]:
        flight(m,x,26.75,width,length)
    # Sloping flowerbeds and flag court at the head of the three stairs.
    rng = Random(194)
    for x0,x1,z0,z1 in [(-25.7,-6.68,54.66,52.31),(8.52,26.1,52.31,48.01),
                        (39.9,53.2,48.01,43.12)]:
        for j in range(36):
            t = (j+.5)/36
            length, w = (1-t)*z0+t*z1-26.75,(x1-x0)/36
            for i in range(24):
                u=(i+.5)/24
                h=4.2*(1-u)+rng.uniform(.19,.32)
                colour = 0xA9B937 if i<6 else 0x834059 if i<11 else 0x446536
                m.box((x0+t*(x1-x0),h*.5,26.75+u*length),(w+.004,h,length/24+.018),
                      tone(colour,rng.uniform(.87,1.07)))
    colours=[0xFCBE13,0x269BA4,0xF03B3C,0x2F9352,0xC4255D,0xFF8629,0x3E77E3]
    for k in range(15):
        main = k==14
        x,z = (0.,24.05) if main else (11.6*(-1 if k<7 else 1),24.3-3.2*(k%7))
        y,w= (23.2,3.31) if main else (15.4,2.15)
        m.box((x,4.302,z),(.51,.204,.51),0x888884)
        m.rod((x,4.2,z),(x,y,z),.083 if main else .054,0x999C9C,8,SATIN)
        def fabric(u,v,gap=0):
            return (x+w*u,y-.13-w*(v*.667+(.24 if not main else .133)*u**1.41),
                    z+.19*u*sin(7.1*u+v+k)+gap)
        last = None
        for a in range(21):
            row = [m.vert(fabric(a/20,b/5),0xDF1525 if main else colours[k%7]) for b in range(6)]
            if last:
                m.join(last,row,loop=False)
            last = row
        if main:
            for u,v in ((5,5),(10,2),(12,4),(12,7),(10,9)):
                pts = []
                for j in range(10):
                    r = (3 if u==5 else 1)*(.382 if j%2 else 1)
                    a = j*tau/10-tau*.25
                    pts.append(m.vert(fabric((u+r*cos(a))/30,(v+r*sin(a))/20,.016),0xFFDF30))
                m.face(pts,False)
    m.box((16.6,.028,60),(5.84,.056,4.08),0x6A6361)
    part(GATE,m,reference=True)
    camera(GATE,(41,1.27,99),(7,15.9,31),28)
