"""An eight-rib commuter umbrella and small planted shoots."""
from math import cos, sin, tau
from random import Random
from mesh import Model, IRON, RUBBER, PAINT, STEEL, CHROME, SATIN


def umbrella():
    m = Model('Umbrella')
    cloth = (.53,.03)
    # Model space is the walker's local space. The right hand stays on the shaft.
    def point(a,r,y):
        return (-.20+r*cos(a),y,.16+r*sin(a))

    def fabric(panel,u,t):
        a = (panel+u)*tau/8
        ridge = sin(u*tau*.5)
        radius = .59*t*(1-.068*ridge*t)
        height = 2.16 - .252*t**2 - .022*ridge*t + .044*ridge*t**7
        return point(a,radius,height)

    m.rod(point(0,0,1.12),point(0,0,2.165),.007,STEEL,7,CHROME)
    m.rod(point(0,0,1.08),point(0,0,1.29),.014,RUBBER,8)
    m.rod(point(0,0,2.136),point(0,0,2.192),.016,IRON,8)
    m.rod(point(0,0,1.886),point(0,0,1.94),.016,IRON,8)
    for k in range(8):
        last = None
        for t in (.016,.24,.5,.72,.9,.958,.973,1.0):
            color = 0xE5E0CD if .955<t<.985 else PAINT
            row = [m.vert(fabric(k,i/4,t),color,cloth) for i in range(5)]
            if last:
                m.join(last,row,loop=False)
            last = row
        m.tube([fabric(k,0,t) for t in (.01,.32,.56,.77,1)],.0035,IRON,4,SATIN)
        m.rod(point(0,0,1.912),fabric(k,0,.52),.0032,STEEL,4,SATIN)
        m.rod(fabric(k,0,.977),fabric(k,0,1.016),.0058,IRON,5)
    m.finish('07 Rain',(-3.48,0,5.93))


def shoots():
    m = Model('Shoots')
    rng = Random(713)
    for i in range(23):
        a = i*2.399
        h = rng.uniform(.044,.114)
        r = rng.random()**.5*.237
        w = rng.uniform(.029,.058)
        length = rng.uniform(.082,.157)
        x,z = cos(a)*r,sin(a)*r
        q = a+rng.uniform(-1.4,1.4)
        dx,dz = cos(q),sin(q)
        def v(along,y,side,col):
            return m.vert((x+dx*along-dz*side,y,z+dz*along+dx*side),col)
        base = v(-.04,-.041,0,0x464646)
        right = v(length*.38,h*.54,w,0xB7B7B7)
        left = v(length*.38,h*.63,-w,0xC4C4C4)
        tip = v(length,h,0,PAINT)
        m.face([base,right,tip],False)
        m.face([base,tip,left],False)
    m.finish('01 Main entrance',(-5,0,1.93))


def create():
    umbrella()
    shoots()
