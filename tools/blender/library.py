"""University City library. The frontage looks out over the eastern plaza.
One nominal 8.4 m module is stretched to the mapped bay endpoints in game.
"""
from math import pi, sin, cos
from mesh import Model, PAINT, SATIN, MATTE, tone, rot
from architecture import LIBRARY, copy_at, part, camera, flight
from studio import tint
from letters import title

SILVER = 0xDBE3E1
ALU = (.41, .38)
ANODISED = 0x343C41
DEEP = 0x20252B
IRON = 0x464F53
TOP = 33.6
BASE = 12.6
FLOOR = 5.25
PITCH = 8.4


def slats(m, x, y, z, w, n, lateral=False, height=.106, pitch=.235):
    # Open horizontal aluminium louvres with vertical rakes behind them.
    for k in range(n):
        dims = (.092,height,w) if lateral else (w,height,.092)
        m.box((x,y+k*pitch,z),dims,SILVER,finish=ALU)
    count = max(1, round(w/2.45))
    h = pitch*(n-.5)
    for k in range(count+1):
        t = (k/count-.5)*(w-.086)
        m.box((x if lateral else x+t,y+h/2-.1,z+t if lateral else z),
              (.091,h+.092,.091),0xCDD2D2,finish=ALU)


def penthouse():
    m = Model('LibraryTower')
    # Four colour-coded cores with intakes, an access door, cap flashing and
    # a raised white cage. Leave the top open so the roof can be seen.
    m.box((0,1.54,0),(9.72,3.08,7.73),PAINT)
    m.box((0,.19,0),(9.86,.38,7.82),0x606464)
    m.box((0,3.132,0),(10.09,.145,8.06),IRON)
    m.box((0,3.222,0),(9.85,.07,7.79),DEEP)
    for d in (-1,1):
        slats(m,0,3.05,d*4.07,10.26,12,pitch=.218)
        slats(m,d*5.084,3.05,0,8.17,12,True,pitch=.218)
        for k in (-1,0,1):
            z = k*2.16
            m.box((d*4.894,1.78,z),(.14,1.45,1.2),ANODISED)
            for i in range(9):
                m.box((d*4.987,1.15+i*.159,z),(.106,.061,1.13),
                      0x919FA4,finish=ALU,rot=rot(d*.37,'Z'))
    for j in (-1,1):
        m.box((j*2.2,3.63,0),(2.1,.8,4.52),0x6A7777)
        for i in range(2):
            z = i*2.3-1.15
            m.rod((j*2.2,4.03,z),(j*2.2,4.17,z),.85,DEEP,20)
            for k in range(-4,5):
                m.box((j*2.2+k*.16,4.184,z),(.037,.035,1.6-abs(k)*.145),0x87949A,finish=SATIN)
    m.box((2.82,1.39,-3.909),(1.56,2.78,.113),0x495557)
    m.box((2.82,1.31,-3.971),(1.396,2.57,.031),0xA1AEA8)
    m.box((3.38,1.13,-4.025),(.056,.41,.116),SILVER,finish=SATIN)
    return m


def crown():
    m = Model('LibraryCrown')
    slats(m,0,.155,0,8.4,10,False,pitch=.235)
    m.box((0,.028,-.226),(8.4,.184,.56),0xA5B0AF,finish=ALU)
    return m


def roof_bay():
    m = Model('RoofPartition')
    # Individual coloured cross walls; openings link the service walk.
    for z,l in [(-2.05,4.1),(-7.56,4.32)]:
        m.box((-4.116,1.128,z),(.168,2.256,l),PAINT)
    m.box((-4.116,2.15,-4.75),(.168,.212,1.34),PAINT)
    m.box((-4.116,2.28,-4.88),(.22,.064,9.76),0x697272,finish=ALU)
    for i in (-1,1):
        m.box((-4.116,1.036,-4.75+.65*i),(.22,2.07,.072),0x697674)
    m.box((0,1.1,-9.63),(8.4,2.2,.16),0x51585A)
    for i in range(6):
        m.box((0,2.235,-9-i*1.32),(8.4,.246,.13),0x657073,finish=ALU)
    for i in range(6):
        m.box((-4.139+1.4*i,2.396,-12.3),(.12,.16,6.7),0x859193,finish=ALU)
    return m


def light_well():
    m = Model('LibraryAtrium')
    # The centre of the Three.js roof is actually cut away. A sunken glazed
    # monitor sits under the lip, with access walks and a sloped ridge.
    for s in (-1,1):
        for axis in (0,1):
            def slab(x,y,z,w,h,d,color,finish=MATTE):
                if axis:
                    m.box((s*z,y,x),(d,h,w),color,finish=finish)
                else:
                    m.box((x,y,s*z),(w,h,d),color,finish=finish)
            slab(0,-1.25,10.15,20.89,3.28,.5,0x9D9993)
            slab(0,-1.34,9.86,19.78,1.78,.14,0x2E414A)
            for t in range(-8,9,2):
                slab(t,-1.34,9.77,.091,1.82,.126,IRON,SATIN)
            slab(0,.226,12.24,28.67,.45,3.92,0x78756E)
            for d in (10.32,14.1):
                for i in range(3):
                    slab(0,.694+.32*i,d,2*d+.07,.068,.071,SILVER,ALU)
                for i in range(11):
                    slab((i-5)*d/5,.9,d,.061,1.02,.071,SILVER,ALU)
        # Two slopes, meeting on a common glazed ridge.
        slope = rot(s*.137,'X')
        for i in range(12):
            x = (i-5.5)*1.65
            m.box((x,-2.09,s*4.95),(1.65,.157,10.05),tone(0x425963,1-(i%5)*.045),
                  finish=(.159,.4),rot=slope)
            m.box((x-.826,-1.98,s*4.95),(.078,.16,10.05),0x9EA4A3,finish=ALU,rot=slope)
        for i in range(5):
            m.box((0,-1.28-i*.27,s*1.967*i),(19.8,.086,.121),0x58666A,finish=ALU)
    for x in (-19.43,19.43):
        for z in (-13.67,13.67):
            m.box((x,.21,z),(9.96,.42,8.47),0x838686)
    return m


def curtain():
    m = Model('LibraryScreen')
    # Behind the steel mullions, a second layer of horizontal window frames
    # sits in a 34 cm reveal. The fine expanded metal is filtered in GLSL.
    m.box((0,.086,-.215),(8.4,.172,.5),DEEP,finish=SATIN)
    m.box((0,.036,.015),(8.4,.045,.14),IRON,finish=SATIN)
    m.box((0,5.18,-.203),(8.4,.14,.456),DEEP,finish=SATIN)
    for i in range(5):
        x = (i-2)*2.1
        if i<4:
            m.box((x,2.625,-.147),(.065,5.21,.38),ANODISED,finish=ALU)
        m.box((max(-4.16,min(4.16,x)),2.63,-.294),(.068,5.22,.129),DEEP)
    for j in range(3):
        m.box((0,1.35+1.26*j,-.055),(8.4,.053,.221),ANODISED,finish=ALU)
    for j in range(3):
        m.box((0,1.45+j*1.26,-.29),(8.4,.083,.107),DEEP)
    # Solid end closures keep the backing plane hidden at the corners.
    for d in (-1,1):
        m.box((4.166*d,2.625,-.197),(.064,5.25,.413),DEEP)
    return m


def beam_post():
    m = Model('LibraryPier')
    m.box((0,6.3,0),(1.09,12.6,1.36),0xDDDCD6,.039,steps=1)
    m.box((0,.23,0),(1.16,.46,1.43),0x6D6A63,.019,steps=1)
    for k in range(1,12):
        m.box((0,k*1.05,0),(1.096,.019,1.367),0xA3A09C)
    m.box((0,4.31,0),(1.156,.22,1.425),0x767774)
    m.box((0,4.435,0),(1.16,.03,1.431),0xA6A199,finish=SATIN)
    m.box((0,12.313,0),(1.46,.554,1.7),0xD4D5D1,.028,steps=1)
    m.box((0,11.992,0),(1.157,.091,1.454),0x888880)
    for d in (-1,1):
        m.box((d*.525,9.06,.686),(.034,5.66,.041),SILVER,finish=ALU)
    return m


def loggia(stepped):
    m = Model('LibraryReturn' if stepped else 'LibraryBalcony')
    # The projecting parts have folded painted faces, a drip line and rounded
    # corners. Middle loggias turn back into a notch above the gold name.
    def front(a,b,d):
        x = (a+b)/2
        m.box((x,.187,d/2-.048),(b-a,.398,d+.096),PAINT,.059,MATTE,steps=2)
        m.box((x,.41,d-.087),(b-a-.026,.083,.162),PAINT,.024,ALU,steps=1)
        m.box((x,.031,d-.035),(b-a-.08,.027,.072),0x61666B,finish=SATIN)
    if stepped:
        front(-4.2,-2.59,1.39)
        front(-2.61,4.2,.394)
        path = [(-4.114,-.05),(-4.114,1.116),(-4.069,1.238),(-3.96,1.286),
                (-2.891,1.286),(-2.76,1.24),(-2.714,1.124),(-2.714,.45),
                (-2.673,.334),(-2.559,.29),(3.969,.29),(4.066,.24),(4.103,.148),(4.103,-.05)]
        posts = [(-4.114,1.116),(-2.714,1.124),(-2.714,.41),(-.99,.29),(.68,.29),(2.37,.29),(4.103,.15)]
    else:
        front(-4.2,4.2,1.074)
        path = [(-4.11,-.049),(-4.11,.77),(-4.064,.901),(-3.95,.97),
                (3.95,.97),(4.064,.901),(4.11,.77),(4.11,-.049)]
        posts = [(-4.11,.77),(4.11,.77)]+[(j*1.61,.97) for j in range(-2,3)]
    for h in (.664,.939,1.213,1.487):
        m.tube([(x,h,z) for x,z in path],.048 if h>1.4 else .031,SILVER,6,ALU)
    for x,z in posts:
        m.box((x,.953,z-.062),(.049,1.109,.086),0x98A6AA,finish=ALU)
        m.box((x,.463,z-.062),(.118,.063,.121),0x788487,finish=ALU)
    return m


def lounge():
    # Seat pedestal, writing surface, shell backs and four turned legs.
    m = Model('ReadingCorner')
    m.box((0,.744,0),(1.68,.064,.78),0xAF8152,.019,steps=1)
    for x in (-.73,.73):
        m.box((x,.385,0),(.09,.667,.44),0x81766A)
        m.box((x,.073,0),(.162,.08,.568),IRON)
    for x in (-.48,.48):
        for d in (-1,1):
            m.box((x,.445,d*.624),(.424,.05,.419),0x965334)
            m.box((x,.682,d*.822),(.421,.389,.06),0x985B3D,rot=rot(d*.137))
            for s in (-1,1):
                m.box((x+s*.17,.231,d*.627),(.039,.416,.29),0x394041)
    m.box((.29,.806,0),(.296,.048,.195),0xB85E40,rot=rot(.12,'Y'))
    m.box((.29,.836,0),(.289,.021,.191),0xE5E1CF,rot=rot(.12,'Y'))
    return m


def create():
    # The camera faces a regularised front elevation. Three.js adjusts these
    # bays to the four mapped sides and the off-centre entry.
    tower = tint(part(LIBRARY,penthouse(),(19.43,TOP,13.67)),0x19639D)
    for x,z,color in [(19.43,-13.67,0xC28B45),(-19.43,-13.67,0x367355),(-19.43,13.67,0xCA6F3E)]:
        tint(copy_at(tower,(x,TOP,z)), color)
    part(LIBRARY,light_well(),(0,TOP,0))
    part(LIBRARY,title(),(0,BASE+1.377,38.95))
    units = {}
    def place(key, make, xyz, yaw=0, color=None):
        if key in units:
            obj = copy_at(units[key],xyz,yaw)
        else:
            obj = units[key] = part(LIBRARY,make(),xyz)
            obj.rotation_euler.z = obj['assembly_yaw'] = yaw
        if color:
            tint(obj,color)
        return obj

    guide = Model('图书馆 · Glazing and datum')
    guide.box((0,6.3,0),(57.6,12.6,57.6),0x536875)
    guide.box((0,BASE+9.05,0),(67.3,18.08,67.3),0x384146)
    guide.box((0,2.097,0),(80,4.19,80),0xADA8A2)
    guide.box((0,BASE-.18,0),(75.6,.36,75.6),0xCACAC4)
    guide.box((25.2,10.5,0),(25.2,4.2,75.6),0x283239)
    for x, width in [(-17,11.2),(0,14.4),(17,11.2)]:
        flight(guide,x,40,width,19.7,True)
    for d in (-1,1):
        guide.box((d*24,TOP-.16,0),(28,.32,75.6),0x5B605E)
        guide.box((0,TOP-.16,d*24),(20,.32,28),0x5B605E)
    for i in range(4):
        yaw = i*pi/2
        def at(x,y,z=37.8):
            return (x*cos(yaw)+z*sin(yaw),y,z*cos(yaw)-x*sin(yaw))
        def wall(x,y,z,w,h,d,tint):
            guide.box(at(x,y,z),(w,h,d),tint,rot=rot(yaw,'Y'))
        mint, blue, red, apricot, white = 0x458466,0x2185C4,0xE9693A,0xE4A278,0xE7E8E4
        lip = [{1:apricot,4:white,6:mint}, {4:red}, {0:mint,2:blue,4:mint,6:apricot,8:blue}, {}]
        for k in range(9):
            x = (k-4)*PITCH
            place('pier',beam_post,at(x-3.45,0,37.04),yaw)
            place('crown',crown,at(x,TOP),yaw)
            if 0 < k < 8:
                place('partition',roof_bay,at(x,TOP,37.39),yaw,
                      [mint,red,blue,white,apricot][(k+3*i)%5])
            wall(x,8.32,29.0,8.31,8.35,.17,0x3A505B)
            for v in (-4.2,-2.1,0,2.1):
                wall(x+v,8.32,29.16,.105,8.35,.143,IRON)
            for h in (4.31,6.9,7.43,9.04,11.39):
                wall(x,h,29.16,PITCH,.096,.15,IRON)
            for j in range(4):
                h = BASE+j*FLOOR
                if j == 3 and k in (0,8):
                    for r in range(19):
                        wall(x,TOP-.115-.234*r,37.77,8.4,.107,.124,SILVER)
                    wall(x,TOP-2.5,33.42,8.4,5.08,.1,0x33464E)
                elif k not in lip[j]:
                    place('panel',curtain,at(x,h),yaw)
                    wall(x,h+2.59,37.402,8.4,5.19,.139,0x263037)
                else:
                    stepped = k == 4 and j != 0
                    place('corner' if stepped else 'loggia',lambda: loggia(stepped),at(x,h),yaw,lip[j][k])
                    wall(x,h+.2,35.87,8.4,.4,4.37,0x70767A)
                    wall(x,h+2.68,33.59,8.4,5.16,.197,0x344C57)
                    for p in range(6):
                        wall(x-4.18+1.67*p,h+2.49,33.72,.08,5,.16,ANODISED)
                    for p in range(3):
                        wall(x,h+1.5+p*1.38,33.727,8.4,.088,.169,ANODISED)
                    place('reading',lounge,at(x+1.7,h+.4,36.3),yaw)
            if i==1 or (i==0 and k>=6) or (i==2 and k<3):
                if k in (1,4,7):
                    place('loggia',lambda: loggia(False),at(x,8.4),yaw,apricot)
                else:
                    # Nominal lower panel, scaled in the preview only.
                    p=place('panel',curtain,at(x,8.4),yaw)
                    p.scale.z=.8
    part(LIBRARY,guide,reference=True)
    camera(LIBRARY,(75,64,154),(0,15,7),48)
