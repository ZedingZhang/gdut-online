"""Gateway granite, plaza aggregate and repeatable street furniture."""
from math import cos, sin, pi, tau, exp

from mathutils import Vector, noise
from mesh import Model, STEEL, SATIN, IRON, CHROME, tone, rot

GATE = '01 South entrance'
STREET = '02 Promenade'


def granite():
    # Keep the face broad and gently curved; the pronounced cleavage planes
    # are on the narrow sides. The game projects the inscription onto the UV.
    # In the south elevation the right side steps sharply above the foot,
    # breaks into a shoulder halfway up and narrows towards a small crest.
    profile = [
        (-.06, -1.39, 1.12, .79), (.19, -1.5, 1.28, .92),
        (.65, -1.58, 1.49, .99), (.81, -1.6, 1.62, .95),
        (.94, -1.6, 1.99, .97), (1.07, -1.6, 2.14, 1.01),
        (1.46, -1.56, 2.13, 1.02), (2.04, -1.53, 2.05, 1.05),
        (2.61, -1.47, 2.01, 1.04), (2.87, -1.44, 1.94, 1.02),
        (3.34, -1.35, 1.52, .97), (3.73, -1.21, 1.22, .92),
        (4.16, -1.12, 1.08, .9), (4.48, -1.13, .99, .85),
        (4.8, -.96, .82, .78), (5.04, -.9, .61, .7),
        (5.31, -.81, .54, .58), (5.54, -.53, .33, .48),
        (5.76, -.43, .25, .36), (5.98, -.26, -.025, .18),
        (6.08, -.197, -.089, .077), (6.1, -.162, -.12, .032)]
    m = Model('Granite')
    last = None
    segments, steps = 96, 5
    for i in range((len(profile)-1)*steps+1):
        idx, t = min(i//steps, len(profile)-2), i/steps-min(i//steps, len(profile)-2)
        h, l, r, d = [a+(b-a)*t for a, b in zip(profile[idx], profile[idx+1])]
        row = []
        for j in range(segments+1):
            a = (j/segments-.5)*tau
            x = (r+l)*.5+(r-l)*.5*sin(a)
            z = d*cos(a)+.084*sin(2*a+h)*d
            p = Vector((x, h*.81, z))
            planes = noise.noise(p*1.74, noise_basis='PERLIN_ORIGINAL')
            fine = noise.fractal(p*5.3, .84, 2.11, 3, noise_basis='PERLIN_ORIGINAL')
            # Folded stone bands along a varying diagonal, interrupted by chips.
            fold = h+.54*x-.09*z+.12*planes
            cuts = sum(exp(-((fold-e)/w)**2) for e, w in
                       ((.43,.052), (1.87,.086), (3.27,.064), (4.9,.045)))
            k = min(1, d*2.1)*(.15+.85*min(1, abs(a)*1.12)**2)
            seam = abs(noise.noise(p*1.05, noise_basis='VORONOI_F1')+.23)
            cleft = max(0, 1-seam*8.6)
            displace = k*(.114*planes+.043*fine-.056*cuts+.039*sin(8*a+2*h)-.038*cleft)
            x += sin(a)*displace
            z += cos(a)*displace + .035*sin(h*3)
            y = h + k*(.075*planes+.021*fine+.064*sin(3*a+1.81*h))
            grey = min(255, 242 + 22*planes + 11*fine - 38*k*cuts - 33*k*cleft - 48*max(0, .88-y))
            w = max(0, min(1, (abs(a)-pi*.5)/(pi*.5)))
            # A second wrap well outside the front masks the inscription on the
            # rear of the rock, including the top two narrow cross sections.
            u = (.5+x*.123)*(1-w)+(w if a > 0 else 0)
            row.append(m.vert((x,y,z), tone(0xFFFFFF,grey/255), (u,.023+h/6.1*.95)))
        if last:
            m.join(last, row, loop=False)
        last = row
    m.face(last[:-1], False)
    m.finish(GATE, (-5,0,0))

    p = Model('Pebble')
    p.loft([(0, -.58, 0, .34, .39), (.02, -.26, 0, .94, .83),
            (.04, .19, -.02, .90, .76), (-.11, .56, .02, .57, .37)],
           [0x6A6159, 0xAF9990, 0xEED8C2, 0xFFF8E9], 7, power=.76)
    p.finish(GATE, (-2.3,.58,0))


def bench():
    m = Model('Bench')
    # Crown of each slat is at 46 cm. The back inclines away from the sitter.
    for i in range(5):
        m.box((0,.437,-.19+i*.098),(1.78,.046,.087),
              [0x956035,0xB57844,0xAA663C,0xB27440,0x9F5B33][i], .008)
    for i in range(3):
        m.box((0,.589+i*.124,-.252-i*.024),(1.78,.106,.037),
              [0xA8673D,0xAF7040,0xB97847][i], .008, rot=rot(-.19))
    for s in (-1,1):
        x = s*.705
        m.box((x,.39,0),(.067,.053,.51),IRON,.009,SATIN)
        m.box((x,.037,0),(.124,.042,.558),IRON,.013,SATIN)
        m.tube([(x,.042,-.189),(x,.09,-.155),(x,.31,-.087),
                (x,.36,-.126),(x,.383,-.19),(x,.408,-.245),(x,.875,-.34)],
               [.051,.045,.036,.038,.039,.028,.023], 0x374245, 10, SATIN)
        m.tube([(x,.056,.21),(x,.13,.15),(x,.34,.095),(x,.393,.147)],
               [.048,.039,.028,.036], IRON, 10, SATIN)
        for i in range(5):
            m.rod((x,.458,-.19+i*.098),(x,.462,-.19+i*.098),.009,STEEL,6,CHROME)
        for i in range(3):
            z = -.235-i*.024
            m.rod((x,.589+i*.124,z),(x,.589+i*.124,z+.005),.011,STEEL,6,CHROME)
        for z in (-.237,.237):
            m.rod((x,.052,z),(x,.075,z),.018,STEEL,6,SATIN)
    m.finish(STREET, (0,0,0), True)


def lantern():
    p = Model('Lantern')
    brass = 0xAE8451
    rings = [(0,.178),(.046,.178),(.07,.147),(.083,.097),(.5,.081),
             (.54,.093),(.56,.093),(.58,.065),(.63,.064),(.66,.06),
             (3.9,.042),(3.96,.062),(3.99,.062),(4,.055),(4.07,.06),
             (4.155,.168),(4.178,.168),(4.185,.123)]
    def turn(profile, color):
        p.loft([(0,h,0,r,r) for h,r in profile], color, 16, SATIN)
    turn(rings, IRON)
    turn([(4.57,.191),(4.585,.272),(4.596,.295),(4.616,.295),(4.625,.275),
          (4.705,.132),(4.723,.055),(4.755,.038),(4.773,.018)], IRON)
    for h, radius in [(.524,.09),(.608,.066),(3.958,.065),(4.157,.17),(4.598,.296)]:
        turn([(h,radius),(h+.012,radius)],brass)
    for j in range(6):
        a = (j+.5)*tau/6
        radial = lambda r,y: (cos(a)*r,y,sin(a)*r)
        p.tube([radial(.154,4.164),radial(.172,4.27),radial(.206,4.525),radial(.247,4.59)],
               [.014,.009,.008,.013],IRON,5,SATIN)
        p.rod(radial(.139,.042), radial(.139,.069), .014, STEEL, 6, SATIN)
    p.oval((0,4.784,0),(.031,.035,.031),brass,10,5,SATIN)
    p.finish(STREET, (1.3,0,0))


def bin_pair():
    b = Model('LitterBin')
    b.box((0,.066,0),(1.05,.132,.437),IRON,.021,SATIN)
    for i in (-1,0,1):
        b.box((i*.504,.56,0),(.037,.951,.42),IRON,.01,SATIN)
    for s, color in [(-1,0x62686B),(1,0x225F95)]:
        x = s*.252
        b.box((x,.435,0),(.458,.616,.395),color,.018,SATIN)
        b.box((x,.821,-.05),(.426,.164,.30),0x14191E,.015)
        b.box((x,.939,0),(.47,.097,.435),tone(color,.91),.011,SATIN)
        b.box((x,.75,0),(.457,.021,.431),STEEL,.005,CHROME)
        b.box((x+.169,.439,.205),(.023,.125,.025),STEEL,.005,CHROME)
        b.box((x,.355,.199),(.147,.015,.005),0xD4D9D9)
        if s < 0:
            b.box((x,.491,.199),(.09,.114,.005),0xDEE0E0)
            b.box((x,.563,.199),(.132,.017,.005),0xDEE0E0)
        else:
            for k in range(3):
                a = tau*k/3
                b.box((x+sin(a)*.047,.498+cos(a)*.047,.2),
                      (.139,.025,.006),0xE6EBEB,.002,rot=rot(-a,'Z'))
    b.box((0,1.025,0),(1.132,.072,.512),0x39454B,.014,SATIN)
    b.box((0,1.064,0),(1.085,.013,.469),0x687577,.006,SATIN)
    b.finish(STREET, (-1.64,0,0), True)


def create():
    granite()
    bench()
    lantern()
    bin_pair()
