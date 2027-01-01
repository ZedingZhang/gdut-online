"""教学楼. Mint-painted open galleries, casements and a corner stair hall.
Local x runs along each wing. +z faces the courtyard/street. Origins are on
finished floor lines or (for keystones and the louvres) at the roof coping.
"""
from math import pi
from random import Random
from mesh import Model, MATTE, PAINT, SATIN, rot, tone, native
from architecture import TEACHING, LAMP, part, camera, copy_at, locate
from letters import teaching, numeral
from signs import sign

PIPE = 0x91CBB5
MOSS = 0xB3AC79
TRIM = 0xD1D1C5
CEMENT = 0xCEC8B8
METAL = (.43, .37)
FRAME = 0x303638
ENAMEL = (.51, .21)


def gallery():
    m = Model('AcademicGallery')
    # Building-scale runs use faceted profiles; the top handrail catches
    # sky reflections along a chamfer, dark undersides mark the drip line.
    m.box((0,-.196,.014),(8.4,.368,.238),PAINT)
    m.box((0,-.034,.145),(8.4,.074,.106),0xB6B9A5,finish=METAL)
    m.box((0,-.366,.121),(8.4,.047,.078),0x797764)
    m.box((0,-.327,-.415),(8.4,.169,.31),CEMENT)
    m.rod((-4.2,1.102,0),(4.2,1.102,0),.059,PIPE,7,ENAMEL,False)
    for h in (.307,.572,.84):
        m.box((0,h,0),(8.4,.059,.068),PIPE,finish=ENAMEL)
    for x in (-4.158,-2.1,0,2.1):
        m.box((x,.519,-.048),(.074,1.173,.102),0x759688,finish=ENAMEL)
        m.box((x,.045,-.048),(.135,.109,.146),0x616F66,finish=SATIN)
    return m


def corner():
    # A single wrap around the northwest roof arris. Streaks run down from
    # the coping and have different ends on both faces.
    m = Model('AcademicCorner')
    rng = Random(6)
    for i in range(2):
        def detail(t, y, d, width, height, depth, color, finish=MATTE):
            if i:
                m.box((-d,y,t),(depth,height,width),color,finish=finish)
            else:
                m.box((t,y,-d),(width,height,depth),color,finish=finish)
        detail(2.951,.181,.048,5.981,1.233,.25,0x9D9D7A if not i else 0x94ACAD)
        detail(2.952,.804,.085,6.03,.114,.274,0x6F7164,METAL)
        detail(2.952,-.443,.057,6.03,.08,.272,0x88867B)
        for j in range(24):
            t, height = rng.uniform(.09,5.89), rng.uniform(.18,.88)
            detail(t,.77-height*.5,.176,rng.uniform(.017,.082),height,.014,
                   tone(0x999971 if not i else 0x8FA6A5,rng.uniform(.84,.945)))
        for x in (.66,2.85,5.51):
            detail(x, .089,.193,.019,1.087,.021,0x616A67)
        for x in (.48,4.64):
            detail(x,.76,.257,.195,.16,.28,0x686E6D,METAL)
            detail(x,.69,.395,.18,.11,.033,0xFFDFAD,LAMP)
    return m


def roof_vent():
    m = Model('AcademicLantern')
    for sign in (-1,1):
        for i in (-1,1):
            m.box((sign*3.63,.781,i*2.265),(.46,1.562,.46),0xB7B69F)
        m.box((sign*3.79,2.087,0),(.226,1.221,5.162),MOSS)
        m.box((0,2.087,sign*2.47),(7.81,1.221,.229),0xBDB77D)
        m.box((0,1.57,sign*2.48),(7.997,.206,.297),0x8F8A60)
        for j in range(5):
            y=2.837+j*.224
            m.box((0,y,sign*2.527),(7.94,.069,.087),0xA09958,finish=METAL)
            m.box((sign*3.934,y,0),(.087,.069,5.1),0x908D60,finish=METAL)
        for j in range(5):
            m.box((j*1.938-3.877,3.214,sign*2.53),(.074,1.044,.071),0x757559,finish=METAL)
        for j in (-1,0,1):
            m.box((sign*3.929,3.214,j*2.43),(.071,1.044,.071),0x7A7853,finish=METAL)
    m.box((0,2.7,0),(7.832,.156,5.136),0xA4A187)
    m.box((0,2.794,0),(7.626,.069,4.912),0x676959)
    m.box((0,.13,0),(7.94,.26,5.25),0xBAB59B)
    for x in (-2.4,0,2.4):
        m.box((x,.842,0),(1.635,1.245,2.53),0x6B736A)
        for i in range(4):
            m.box((x,.41+i*.26,1.31),(1.48,.095,.18),0x999C8C,rot=rot(.36))
    return m


def window():
    m = Model('AcademicWindow')
    # The inner winders are set 90 mm back. Upper sashes open outwards.
    for k in range(6):
        m.box(((k-2.5)*.773,1.957,.047),(.07,3.323,.117),FRAME,finish=METAL)
    for y in (.326,1.011,1.882,2.741,3.59):
        m.box((0,y,.069),(3.934,.061,.134),0x363E3D,finish=METAL)
    m.box((0,.247,.108),(4.064,.11,.309),0xAEA597)
    m.box((0,.183,.241),(4.063,.051,.059),0x6B6D67)
    m.box((0,3.713,.151),(4.2,.207,.419),0xBAB6A6)
    return m


def hopper():
    m = Model('UpperSash')
    # Hinge at the head of the transom.
    for x in (-.351,.351):
        m.box((x,-.39,.112),(.049,.808,.058),FRAME,finish=SATIN,rot=rot(-.25))
        m.rod((x,-.646,.005),(x,-.732,.21),.012,0xA7B2AB,5,SATIN)
    for h in (0,-.771):
        m.box((0,h,.012-.25*h),(.741,.049,.068),0x435052,finish=SATIN)
    m.box((0,-.382,.108),(.662,.731,.009),0x5B7679,finish=(.16,.56),rot=rot(-.25))
    return m


def doorway():
    m = Model('AcademicDoor')
    # Double leaf in a thick reveal with a wired transom and a small plaque.
    m.box((0,1.518,.07),(2.021,3.036,.147),0x645F55)
    m.box((0,1.465,.156),(1.849,2.93,.089),0x353F40)
    for s in (-1,1):
        x=s*.454
        m.box((x,1.142,.195),(.895,2.27,.081),0x5D706B)
        m.box((x,1.729,.247),(.711,.794,.055),0x242C2D)
        m.box((x,1.729,.282),(.64,.706,.02),0x56696A,finish=(.18,.47))
        m.box((x,.142,.254),(.864,.18,.047),0xADB1A7,finish=SATIN)
        m.box((x,2.615,.206),(.848,.513,.037),0x587071,finish=(.18,.51))
        m.tube([(s*.137,.842,.25),(s*.137,.842,.333),(s*.137,1.283,.333),(s*.137,1.283,.25)],
               .018,0xB8BCAA,6,SATIN)
    m.box((1.336,2.033,.157),(.462,.283,.063),0x244B45)
    for i in range(3):
        m.box((1.336,1.976+i*.058,.198),(.253 if i==2 else .368,.02,.027),0xD1DDD9)
    m.box((0,3.242,.139),(.972,.142,.221),0xB5B5A7)
    m.box((0,3.231,.256),(.852,.068,.043),0xFBF4DC,finish=LAMP)
    return m


def drain():
    m = Model('RainLeader')
    m.rod((0,0,.112),(0,4.2,.112),.069,0xD7D2C6,10,ENAMEL)
    for y in (.243,2.286,3.87):
        m.rod((0,y-.038,.112),(0,y+.038,.112),.084,0xBDB8AB,10,ENAMEL)
        m.box((0,y,.049),(.266,.073,.108),0x8D8B80,finish=SATIN)
    m.box((.349,1.755,.067),(.414,.611,.13),0xA6A99E)
    m.box((.349,1.757,.132),(.357,.552,.028),TRIM)
    m.box((.422,1.755,.161),(.077,.073,.04),0x6D776F)
    return m


def stair():
    m = Model('AcademicStair')
    # Half-landing against a tiled shear wall. Both inclined stringers are
    # visible from the junction through a full-height slot in the top floor.
    m.box((0,1.71,-3.544),(7.81,3.42,.18),0x96927D)
    m.box((0,1.71,-.084),(.45,3.42,.457),0xC6C2B6,.024,steps=1)
    for s in (-1,1):
        m.box((s*3.812,1.71,-1.69),(.201,3.42,3.56),0xADAB98)
    m.box((2.815,1.564,-1.822),(1.673,.272,3.242),TRIM)
    m.box((2.813,1.731,-1.822),(1.67,.071,3.226),0x999382)
    for k in range(2):
        z=-.973-1.628*k
        sign=1-2*k
        for i in range(10):
            x=sign*(i*.31-.992)
            y=(10*k+i+1)*.17
            m.box((x,y-.127,z),(.318,.253,1.489),0xAAA794)
            m.box((x-sign*.14,y-.03,z),(.056,.064,1.486),0xDDD8CD)
        for d in (-1,1):
            zz=z+d*.71
            m.box((.4,1.7*k+.68,zz),(3.623,.24,.113),CEMENT,rot=rot(.501*sign,'Z'))
            for j in range(5):
                t=j/4
                x=sign*(-1.068+3*t)
                y=1.7*(k+t)
                dh = max(0, min(1.036,3.38-y))
                if dh > .02:
                    m.box((x,y+dh/2,zz),(.038,dh,.053),0x95ABA1,finish=METAL)
            for h in (.53,1.037):
                t = min(1,(3.384-k*1.7-h)/1.7)
                m.rod((-1.068*sign,k*1.7+h,zz),((-1.068+3*t)*sign,k*1.7+1.7*t+h,zz),.035,PIPE,6,ENAMEL)
    m.box((-2.371,3.265,-1.643),(1.548,.092,.219),TRIM)
    m.box((-2.371,3.209,-1.643),(1.461,.043,.184),0xE5F1DF,finish=LAMP)
    return m


def fitting():
    m = Model('GalleryLight')
    m.box((0,-.069,0),(1.412,.134,.246),0x77796F)
    m.box((0,-.136,0),(1.385,.055,.207),0xB2B2A7)
    for d in (-1,1):
        m.rod((-.603,-.186,d*.05),(.608,-.186,d*.05),.029,0xF7F1DA,6,LAMP)
    return m


def create():
    stock, used = {}, set()
    y = 16
    for name,obj in [('gallery',gallery()), ('corner',corner()), ('vent',roof_vent()),
                     ('window',window()), ('hopper',hopper()), ('door',doorway()),
                     ('drain',drain()), ('stair',stair()), ('light',fitting()),
                     ('word',teaching()), ('n6',numeral(6)), ('incubator',sign()), ('college',sign(True))]:
        # Linked metric section through the two wings. In game the same
        # assembly is fitted independently to each mapped academic block.
        stock[name] = part(TEACHING,obj,(0,0,0))
    # Face the two signed elevations towards the overview camera. The same
    # half turn applies to the envelope, camera and assemblies, not the GLB.
    def front(p):
        return (25.2-p[0],p[1],25.2-p[2])
    def set_at(name,p,yaw=0):
        p, yaw = front(p), yaw+pi
        if name in used:
            return copy_at(stock[name],p,yaw)
        used.add(name)
        obj = stock[name]
        obj.location = native(locate(TEACHING,p))
        obj.rotation_euler.z = yaw
        obj["assembly_yaw"] = yaw
        return obj
    set_at('corner',(0,y,0))
    set_at('word',(3.71,y+.233,-.208),pi)
    set_at('n6',(1.36,y+.233,-.208),pi)
    set_at('word',(-.208,y+.233,1.36),-pi/2)
    set_at('n6',(-.208,y+.233,3.71),-pi/2)
    set_at('incubator',(11.79,y+.39,-.244),pi)
    set_at('college',(-.18,y-1.574,18.95),-pi/2)
    for j in range(1,6):
        # Spare building numbers stay outside the 教6 scene.
        numeral(j).finish('09  楼号字库 · Numerals',((j-3)*2,1,-13))
    datum = Model('教六 · Gallery section')
    for k in range(4):
        level = k*4.2
        for i in range(2):
            def loc(a,h,d):
                return (d,h,a) if i else (a,h,d)
            yaw=-pi/2 if i else pi
            for j in range(3):
                a=4.2+j*8.4
                set_at('gallery',loc(a,level+4.2,.25),yaw)
                if k<3 or j!=1 or not i:
                    cut = 3.52 if j==0 else 0
                    datum.box(loc(a+cut/2,level+1.87,3.52),(8.4-cut,3.74,.19),0xC7C1AF,rot=rot(yaw,'Y'))
                    for r in (-1,1):
                        if j==0 and r<0:
                            continue
                        t=a+r*2.1
                        if i and (j+k)%2 and r<0:
                            set_at('door',loc(t,level,3.419),yaw)
                        else:
                            set_at('window',loc(t,level,3.426),yaw)
                            datum.box(loc(t,level+1.95,3.414),(3.86,3.27,.022),0x435860,rot=rot(yaw,'Y'))
                            if r>0 and k<3:
                                set_at('hopper',loc(t,level+3.57,3.294),yaw)
                set_at('light',loc(a,level+3.76,1.4),yaw)
                set_at('drain',loc(a+4.08,level,3.38),yaw)
                u,_,v=loc(a-3.6,0,.6)
                if k==0 and (i or j):
                    datum.rod((u,0,v),(u,16.41,v),.346,0xCDCABD,14)
            # Butt the two halves of the L together without coplanar faces.
            cut = 8.4 if i else 0
            datum.box(loc(12.6+cut/2,level+3.98,4.36),(25.2-cut,.424,8.08),CEMENT,rot=rot(yaw,'Y'))
            datum.box(loc(25.1,level+1.89,6.05),(.2,3.78,4.64),0xC4C2B6,rot=rot(yaw,'Y'))
            datum.box(loc(16.8,level+1.89,8.3),(16.8,3.78,.2),0xB5B29F,rot=rot(yaw,'Y'))
    set_at('stair',(3.42,12.6,12.6),-pi/2)
    set_at('vent',(6,16.82,5.48))
    set_at('vent',(5,16.82,19),pi/2)
    part(TEACHING,datum,front((0,0,0)),reference=True).rotation_euler.z = pi
    camera(TEACHING,front((-33,15.6,-23)),front((7,9.4,9)),39)
