"""Floating leaves, flowers, marginal reeds, and water birds."""
from math import cos, sin, tau, pi
from random import Random
from mesh import Model, tone, rot

LAKE = '05 Lakeside'


def lilies():
    rng = Random(2841)
    m = Model('Pads')
    for x,z,r in [(0,0,.248),(.398,.088,.189),(-.232,.297,.137),
                  (.219,-.312,.164),(-.365,-.162,.157),(.127,.356,.125)]:
        facing = rng.random()*tau
        color = rng.choice([0x508444,0x689C46,0x739A44,0x437741])
        centre = m.vert((x,.007,z),tone(color,.55))
        last = None
        for i in range(22):
            a = facing+.22+i*(tau-.44)/21
            r0 = r*(1+.031*cos(a*5))
            k = 1 if i%2 else .92
            row = [centre]
            for f,y,shade in [(.56,.012,.81),(.95,.015,1),(1,.022,.99)]:
                row.append(m.vert((x+f*r0*cos(a),y+.007*sin(a*3)*f,z+f*r0*sin(a)),
                                  tone(color,shade*k),(.42,.06)))
            if last:
                m.face([centre,row[1],last[1]])
                m.join(row[1:],last[1:],loop=False)
            last = row
    m.finish(LAKE,(-4,0,4))

    m = Model('Lily')
    m.rod((0,-.06,0),(0,.052,0),.006,0x718347,6)
    m.oval((0,.063,0),(.028,.021,.028),0xFFC53B,9,5)
    for j in range(21):
        a = j*2.4
        k = j/21
        last = None
        for t,c in [(0,0xA92C54),(.46,0xFA689A),(.8,0xFFC0D5),(1,0xFFF2EA)]:
            d = .006+t*(.105-.063*k)
            y = .029+t*(.064+.059*k)-.022*sin(pi*t)
            row = []
            for s in (-1,0,1):
                w = s*(.001+.023*sin(pi*t))
                row.append(m.vert((d*cos(a)-w*sin(a),y+abs(w)*.42,d*sin(a)+w*cos(a)),c))
            if last:
                m.join(last,row,loop=False)
            last = row
    m.finish(LAKE,(-4,0,4))


def rushes():
    m = Model('Reeds')
    rng = Random(913)
    for i in range(33):
        a = i*2.4
        x, z = .27*cos(a)*rng.random(),.27*sin(a)*rng.random()
        h = .54+.73*rng.random()
        spread = .14+.38*rng.random()
        if i%7 == 0:
            m.rod((x,-.24,z),(x+.08,h,z),.006,0x749049,4)
            m.rod((x+.066,h-.195,z),(x+.079,h-.034,z),.016,0x835733,6)
        last = None
        for t,c in [(0,0x374A29),(.34,0x557436),(.64,0x708A3A),(.88,0x8DA446),(1,0xA3AB51)]:
            d = spread*t*t*t
            row = []
            for s in (-1,0,1):
                w = s*(.002+.016*sin(pi*t))
                l = d+abs(w)*.39
                row.append(m.vert((x+l*cos(a)-w*sin(a),-.13+h*t-spread*.62*t**5,
                                   z+l*sin(a)+w*cos(a)),c))
            if last:
                m.join(last,row,loop=False)
            last = row
    m.finish(LAKE,(-5,0,4))


def create():
    lilies()
    rushes()
    duck()
    egret()
    royal_palm()



def duck():
    # The nape pivots above the breast so a feeding bird can dip its bill.
    body = Model('Duck')
    brown, buff = 0x81462B,0xBAAE9F
    body.oval((0,.035,-.016),(.117,.119,.247),buff,18,10,rot=rot(.06))
    body.oval((0,.062,.128),(.103,.119,.113),brown,15,9)
    body.oval((0,.082,-.155),(.094,.054,.129),0x494643,12,7)
    for s in (-1,1):
        body.oval((s*.074,.078,-.047),(.046,.061,.178),0x8D8071,14,7,rot=rot(.095))
        for i in range(5):
            body.oval((s*(.083+.006*i),.123-.011*i,-.082+.019*i),
                      (.015,.018,.133),tone(0xAD9E85,.9+.045*(i%3)),9,4,rot=rot(.04*i))
        body.oval((s*.109,.078,-.115),(.012,.014,.067),0xDEDED5,9,4)
        body.oval((s*.106,.062,-.114),(.012,.013,.061),0x354285,9,4)
        body.oval((s*.029,.117,-.23),(.038,.016,.084),0x292928,9,4,rot=rot(.28))
    body.finish(LAKE,(-6.2,0,4))
    head = Model('DuckHead')
    green = 0x1A5646
    head.loft([(0,-.054,0,.063,.067),(0,.009,.007,.055,.061),
               (0,.019,.008,.053,.058),(0,.027,.01,.051,.055),
               (0,.074,.019,.051,.059)],
              [brown,brown,0xFAEFDE,0xEEE7D7,green],14)
    head.oval((0,.095,.033),(.065,.068,.078),green,16,9,finish=(.36,.06))
    for s in (-1,1):
        head.oval((s*.056,.108,.06),(.011,.011,.011),0x100F0E,8,5,finish=(.15,.21))
        head.oval((s*.026,.078,.148),(.002,.002,.004),0x463621,6,4)
    head.oval((0,.072,.135),(.039,.016,.077),0xDC9A33,14,6,rot=rot(.089))
    head.oval((0,.064,.194),(.035,.012,.02),0xEBB94B,9,5)
    head.finish(LAKE,(-6.2,.138,4.146))


def egret():
    bird = Model('Egret')
    white = 0xF2F0E7
    bird.oval((0,0,0),(.076,.089,.213),white,12,7)
    bird.tube([(0,-.019,.123),(0,-.016,.211),(0,.044,.212),(0,.086,.143),
               (0,.133,.171),(0,.148,.269)],[.066,.048,.036,.03,.021,.025],white,9)
    bird.oval((0,.14,.268),(.033,.034,.06),white,10,7)
    bird.rod((0,.138,.29),(0,.128,.446),[.015,.001],0x393327,7)
    for s in (-1,1):
        x = s*.025
        bird.oval((x,.15,.291),(.005,.006,.006),0x2C2924,7,4)
        bird.rod((x,-.037,-.121),(x,-.024,-.424),[.009,.004],0x352F27,6)
        bird.rod((x,-.024,-.409),(x,-.033,-.494),.005,0x938449,5)
    for i in range(-3,4):
        bird.oval((i*.018,.004,-.182),(.025,.008,.105),0xEAE7DE,7,4,rot=rot(-.11*i,'Y'))
    bird.finish(LAKE,(-7.5,.64,4))

    # From the shoulder outwards. Separate primaries overlap along the trailing edge.
    wing = Model('EgretWing')
    path = [(0,.013,-.142,.103),(.094,.048,-.191,.124),(.23,.064,-.206,.146),
            (.316,.051,-.129,.171),(.4,.029,-.089,.122),(.506,.003,-.062,.049)]
    last = None
    for x,y,back,front in path:
        row = []
        for t in (0,.38,.71,1):
            row.append(wing.vert((x,y+.027*sin(t*pi),back*(1-t)+front*t),white))
        if last:
            wing.join(last,row,loop=False)
        last = row
    for i in range(12):
        a = .06+.113*i
        origin = (.17+i*.021,.035,.023+i*.004)
        p = (origin[0]+sin(a)*.121,origin[1]-.037,origin[2]-cos(a)*.121)
        wing.oval(p,(.033,.011,.153),tone(white,.958+.018*(i%3)),8,4,
                  rot=rot(-a,'Y') @ rot(-.28))
    wing.finish(LAKE,(-7.5,.64,4))



def royal_palm():
    from mathutils import Vector
    rng = Random(718)
    m = Model('Palm')
    # Trunk bulge, growth scars and smooth green crownshaft.
    rings, colors = [], []
    for i in range(26):
        y = i*.254
        r = .239-.004*i+.047*sin(i*.137)+.075*max(0,1-.46*i)
        x = .24*sin(y*.178)
        for h,k,color in [(-.04,1,0x847A69),(.015,1.04,0xAB9B83),(.046,1,0x766E60)]:
            rings.append((x,y+h,0,r*k,r*k))
            colors.append(tone(color,.92+rng.random()*.13))
    for y,r,c in [(6.51,.19,0x746758),(6.59,.209,0x827549),(6.75,.226,0x848352),
                  (7.62,.188,0x657438),(8.11,.138,0x627439),(8.34,.11,0x84974C)]:
        rings.append((.24,y,0,r,r))
        colors.append(c)
    m.loft(rings,colors,12)
    for j in range(24):
        a = j*2.39996+rng.uniform(-.17,.17)
        side = Vector((-sin(a),0,cos(a)))
        direction = Vector((cos(a),0,sin(a)))
        length = rng.uniform(3.58,4.05)
        index = j/23
        tilt = -.36+index*1.61
        bend = .39+.13*rng.random()
        def spine(t):
            return (Vector((.24,7.87+.46*index+t*length*(sin(tilt)-bend*t),0))
                    +direction*(.085+t*length*cos(tilt*.79))+.1*sin(t*pi)*side)
        m.tube([spine(i/10) for i in range(11)],[.063*(1-.91*i/10) for i in range(11)],
               0x7C873E if j>3 else 0x71683D,5,caps=False)
        leaf = rng.choice([0x5A7A32,0x6C8739,0x537134,0x608238,0x7A912C]) if j>1 else 0x756933
        for i in range(21):
            for s in (-1,1):
                f = .131+(.019*s+i)*.041
                width = (.16+.66*sin(pi*f)**.73)*rng.uniform(.87,1.13)
                p = spine(f)
                end = (p+side*(s*width*.76)+direction*(.15+f*.31)
                       +Vector((0,-width*(.45+.27*f+rng.uniform(-.13,.17)),0)))
                mid = p.lerp(end,.52) + Vector((0,.115,0))
                base = tone(leaf,(.84+.17*index)*rng.uniform(.83,1.16))
                verts = [m.vert(v,tone(base,k)) for v,k in [
                    (p-.037*direction,.79),(p+.037*direction,.86),
                    (mid+.091*direction,1.13),(end,1.25),(mid-.091*direction,1.06)]]
                if s>0:
                    verts.reverse()
                m.face(verts[:3]+verts[-1:])
                m.face(verts[2:])
    m.finish('06 Challenge Road',(6,0,-5))
