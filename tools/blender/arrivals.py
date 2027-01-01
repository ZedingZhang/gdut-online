"""Orientation-day canopy, folding desk, chairs and wheeled luggage."""
from math import pi, sin, cos
from mathutils import Vector
from mesh import Model, SATIN, STEEL, RUBBER, CHROME, IRON, ENAMEL, PAINT, rot

SECTION = '04 Orientation'
RED = 0xAC1025
EDGE = 0x801021
WHITE = 0xF7EFE5


def pavilion():
    m = Model('Canopy')
    # 3.4 m pop-up shelter. Creases converge at the centre of the fly.
    for side in range(4):
        turn = rot(side*pi/2,'Y')
        def local(x,y,z):
            return turn @ Vector((x,y,z))
        last = None
        for j in range(11):
            f = j/10
            row = []
            for i in range(29):
                t = (i/14-1)
                z = 1.706*(1-f)+.033*f
                sag = (1-t*t)*(1-f)*(.038+.34*f)
                ripple = .012*cos(t*26+f*1.3)*(1-f)**2
                y = 2.55+f*.88-sag+ripple
                row.append(m.vert(local(z*t,y,z),RED if abs(t)<.997 else EDGE))
            if last:
                m.join(last, row, loop=False)
            last = row
        m.rod(local(-1.706,2.551,1.706),local(0,3.426,0),.015,EDGE,5)
        # Valance with a double hem and a slight centre droop.
        last = None
        for i in range(33):
            t = i/16-1
            row = []
            for v, col in [(0,EDGE),(.019,WHITE),(.029,RED),(.065,RED),(.32,RED),(.343,EDGE)]:
                y = 2.214+v-.036*(1-t*t)
                row.append(m.vert(local(t*1.706,y,1.702+.006*cos(t*46)),col))
            if last:
                m.join(row,last,loop=False)
            last = row
        m.box(local(1.598,1.24,1.598),(.046,2.48,.046),0xE5E4DE,.004,SATIN)
        m.box(local(1.598,.043,1.598),(.18,.082,.18),0x353B42,.01)
        for y in (.93,2.12,2.435):
            m.box(local(1.598,y,1.598),(.063,.075,.064),IRON,.006)
        for i in range(-2,2):
            for k in (-1,1):
                m.rod(local(.797*i,2.285+.154*k,1.596),
                      local(.797*(i+1),2.285-.154*k,1.596),.012,STEEL,5,SATIN)
    m.box((0,3.425,0),(.072,.035,.072),EDGE,.006)
    m.finish(SECTION, (0,0,4.2))


def desk():
    m = Model('Reception')
    m.box((0,.744,0),(2.29,.052,.665),WHITE,.019)
    for s in (-1,1):
        for k in (-1,1):
            m.rod((s*.95,.022,k*.264),(s*.635,.723,-k*.205),.024,IRON,8,SATIN)
            m.rod((s*.95,.012,k*.264),(s*.934,.058,k*.241),.028,RUBBER,8)
        m.rod((s*.862,.25,-.197),(s*.862,.25,.197),.016,STEEL,6,SATIN)
    # A gathered table skirt with vertical seams and a folded hem.
    last = None
    for j in range(5):
        row = []
        for i in range(81):
            x = (i/40-1)*1.15
            fold = (.008*sin(x*33)+.012*sin(x*19))*(1-j*.211)
            row.append(m.vert((x,.044+j*.179+.021*sin(x*14)*(1-j/4),
                               .332+fold), EDGE if not j else RED))
        if last:
            m.join(last,row,loop=False)
        last = row
    # Booklets, forms, water bottles and pens.
    for i,(x,z,h,c) in enumerate([(-.756,-.022,.062,0xBF3441),(-.346,.07,.018,0x326A83),
                                   (.441,.081,.052,0xC3423C),(.737,-.06,.071,0xDDAC59)]):
        m.box((x,.771+h*.5,z),(.212,h,.284),0xEEE7DE,.003,rot=rot(.1*i,'Y'))
        m.box((x,.773+h,z),(.217,.005,.287),c,.002,rot=rot(.1*i,'Y'))
        m.box((x,.775+h,z),(.132,.004,.024),WHITE)
    for x in (-.927,.074,.939):
        z = -.133
        m.loft([(x,y,z,r,r) for y,r in [(.77,.029),(.782,.034),(.871,.034),(.924,.033),
                (.946,.017),(.971,.014)]], [0x88B7CB,0xB6DCE5,0x84A9C0,0xBDE1EF,0xCAEBF1,0xE1EEED],
                10, (.19,.16))
        m.rod((x,.817,z),(x,.879,z),.035,0xE7EDEA,10)
        m.rod((x,.962,z),(x,.981,z),.017,0xB11930,10)
    for i in range(3):
        m.rod((.158+i*.021,.776,.122),(.208+i*.036,.776,-.002),.0042,IRON,6)
    m.finish(SECTION,(0,0,4.87),True)


def chair():
    m = Model('FoldingChair')
    m.box((0,.433,0),(.397,.048,.405),0x993241,.021)
    m.box((0,.738,-.248),(.425,.17,.049),0xA83745,.021,rot=rot(-.16))
    for s in (-1,1):
        x = s*.187
        m.tube([(x,.015,.192),(x,.435,-.171),(x,.808,-.267)],.014,IRON,7,SATIN)
        m.rod((x,.016,-.183),(x,.408,.178),.014,IRON,7,SATIN)
    m.finish(SECTION,(.573,0,4.12),True)


def suitcase():
    m = Model('Case')
    m.box((0,.324,0),(.385,.532,.235), PAINT, .055, (.36,.12), steps=5)
    for s in (-1,1):
        for i in range(-3,4):
            m.box((.043*i,.323,s*.115),(.021,.432,.016),PAINT,.008,(.33,.18),steps=3)
        m.box((s*.192,.326,0),(.008,.459,.021),IRON,.003)
        for z in (-.072,.072):
            x = .147*s
            m.rod((x,.034,z),(x,.083,z),.022,IRON,9,SATIN)
            m.rod((x-.017,.028,z),(x+.017,.028,z),.028,RUBBER,12)
            m.rod((x-.018,.028,z),(x+.018,.028,z),.013,STEEL,9,SATIN)
        m.rod((s*.085,.564,.073),(s*.085,.624,.073),.013,IRON,8)
    m.box((0,.59,0),(.297,.009,.022),IRON,.004)
    m.box((0,.461,-.124),(.107,.042,.008),0x273B4A,.004,SATIN)
    m.box((0,.463,-.129),(.063,.011,.004),0xEAD7A1)
    m.box((.161,.522,-.118),(.047,.095,.015),0xC23932,.005,rot=rot(-.14,'Z'))
    m.finish(SECTION,(-1.94,0,5.31),True)
    m = Model('TowBar')
    for s in (-1,1):
        x = s*.085
        m.rod((x,0,0),(x,1,0),.0085,STEEL,10,CHROME)
        m.rod((x,.005,0),(x,.435,0),.011,STEEL,10,CHROME)
    m.finish(SECTION,(-1.94,.606,5.383))
    m = Model('Grip')
    m.box((0,0,0),(.201,.031,.036),RUBBER,.013,steps=3)
    m.box((0,.014,0),(.049,.006,.02),0x697A88,.003,SATIN)
    m.finish(SECTION,(-1.94,1.606,5.383),True)


def create():
    pavilion()
    desk()
    chair()
    suitcase()
