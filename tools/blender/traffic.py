"""An unbranded compact electric saloon, with articulated wheels."""
from math import pi, tau, sin, cos, sqrt
from mesh import Model, PAINT, CHROME, IRON, SATIN, STEEL, RUBBER, rot

SECTION = "08 Ring road"
ORIGIN = (-2.5, 0, -5.4)
GLASS = 0x273A49
GLAZE = (.119, .53)
FINISH = (.255, .49)
AXLE = 1.35
RADIUS = .33


def cross_section(z):
    """Longitudinal body profile with wheel wells cut into the rocker."""
    profile = [
        (-2.255,.67,.707),(-2.206,.76,.83),(-2.136,.824,.885),
        (-1.94,.884,.953),(-1.47,.918,1.012),(-.873,.91,.972),
        (.18,.895,.934),(.963,.902,.92),(1.361,.917,.884),
        (1.921,.864,.79),(2.114,.802,.743),(2.213,.735,.664),(2.242,.611,.535),
    ]
    for (a,w0,h0),(b,w1,h1) in zip(profile,profile[1:]):
        if a<=z<=b:
            u=(z-a)/(b-a)
            w,h=w0+(w1-w0)*u,h0+(h1-h0)*u
            break
    d = abs(abs(z)-AXLE)
    base = .20+.096*max(0,(abs(z)-1.75)*2)
    cut = RADIUS+sqrt(max(0,.382**2-d*d)) if d<=.382 else base
    r = h-cut
    side = [(.98*w,cut+.15*r),(w,cut+.61*r),(.989*w,h-.089*r),(.947*w,h-.016),(.79*w,h+.014)]
    return side + [(0,h+.028)] + [(-x,y) for x,y in reversed(side)] + [
        (-.961*w,cut),(-.68*w,cut),(-.66*w,base),(.66*w,base),(.68*w,cut),(.961*w,cut)]


def plate(m, side):
    """Fictional fleet ID, drawn with segments so it needs no local font."""
    m.box((0,.498,side*2.26),(.475,.159,.021),IRON,.009,SATIN)
    m.box((0,.498,side*2.274),(.444,.136,.009),0x98CEAC,.004)
    ink = 0x19372F
    glyphs = {
        'G':[(2,3),(2,4),(-2,4),(-2,-4),(2,-4),(2,0),(0,0)],
        'D':[(-2,-4),(-2,4),(1,4),(2,3),(2,-3),(1,-4),(-2,-4)],
        '0':[(2,4),(-2,4),(-2,-4),(2,-4),(2,4)],
        '4':[(1,-4),(1,4),(-2,-1),(2,-1)],
        '2':[(-2,4),(2,4),(2,0),(-2,0),(-2,-4),(2,-4)],
        '6':[(2,4),(-2,4),(-2,-4),(2,-4),(2,0),(-2,0)],
    }
    for i, letter in enumerate('GD.0426'):
        x = (i-3) * .059
        if letter == '.':
            m.box((side*x,.497,side*2.281),(.013,.013,.004),ink)
        else:
            m.tube([(side*(x+u*.009),.497+v*.01,side*2.281)
                    for u,v in glyphs[letter]],.0058,ink,4)


def body():
    m = Model('CarShell')
    stations = [-2.255,-2.206,-2.136,-1.94,-1.47,-.873,.18,.963,1.361,1.921,2.114,2.213,2.242]
    for a in [-AXLE,AXLE]:
        stations += [a-.394,a+.394]
        stations += [a+.382*cos(i*pi/14) for i in range(15)]
    last = None
    for z in sorted(stations):
        row = [m.vert((x,y,z),PAINT if 0.66<abs(x) or y>.55 else IRON, FINISH)
               for x,y in cross_section(z)]
        if last:
            m.join(last,row)
        else:
            m.face(row[::-1],False)
        last = row
    m.face(last,False)
    # Windscreen and side glazing. The passenger cell narrows toward the roof.
    m.loft([(0,y,z,w,d) for y,z,w,d in [
        (.886,-.194,.798,1.53),(.957,-.227,.85,1.423),
        (1.121,-.24,.817,1.212),(1.37,-.264,.732,.857),
        (1.435,-.262,.67,.694)]],GLASS,28,GLAZE,.35)
    m.loft([(0,1.385,-.26,.663,.736),(0,1.434,-.259,.693,.71),
            (0,1.477,-.25,.625,.671),(0,1.499,-.21,.501,.572)],PAINT,26,FINISH,.41)
    for side in [-1,1]:
        def p(x,y,z):
            return (side*x,y,z)
        # A/B/C pillars, rain gutters, bright window surround.
        rail = [p(.781,.953,-1.443),p(.736,1.213,-1.16),p(.656,1.399,-.954),
                p(.648,1.439,-.656),p(.655,1.439,.208),p(.674,1.37,.473),
                p(.753,1.121,.795),p(.783,.957,.989),p(.786,.888,1.104)]
        m.tube(rail,[.088,.076,.05,.033,.032,.041,.043,.044,.03],PAINT,8,FINISH)
        m.rod(p(.851,.919,-.16),p(.71,1.421,-.241),.046,RUBBER,6,SATIN)
        m.tube([p(.812,.979,-1.312),p(.855,.962,-.68),p(.856,.945,.341),
                p(.846,.929,.813),p(.785,.923,1.068)],.013,STEEL,6,CHROME)
        m.rod(p(.897,.273,-.927),p(.893,.273,.927),.033,IRON,6,SATIN)
        for z in (-.922,-.166,.917):
            # Each door follows the curvature of the pressed side panel.
            edge = [p(x+.001,y,z) for x,y in cross_section(z)[:4]]
            m.tube(edge,.004,IRON,5)
        for z in (-.946,.061):
            m.box(p(.912,.811,z),(.032,.031,.156),STEEL,.011,CHROME)
        m.rod(p(.829,.99,.754),p(.982,1.04,.771),.024,IRON,7)
        m.oval(p(.991,1.059,.747),(.113,.052,.078),PAINT,12,6,FINISH)
        m.oval(p(.991,1.058,.703),(.109,.041,.041),IRON,12,5,GLAZE)
        for a in [-AXLE,AXLE]:
            arch=[p(.894,.331+.375*sin(pi*i/14),a+.375*cos(pi*i/14)) for i in range(15)]
            m.tube([p(.884,.216,a+.381),*arch,p(.892,.222,a-.383)],.016,IRON,6)
            m.rod(p(.64,RADIUS,a),p(.762,RADIUS,a),.304,RUBBER,18)
        # Windscreen wipers and a hood reveal line.
        a = .34*side
        m.tube([(a-.283,.982,1.169-abs(a-.283)**5*.8),
                (a,1.004,1.146),(a+.283,1.026,1.116-abs(a+.283)**5*.8)],.009,RUBBER,6)
        m.rod((a-.231,.96,1.212),(a,1.004,1.146),.011,IRON,5)
        m.tube([p(x,y+.001,z) for z in (1.361,1.921,2.114,2.213)
                for x,y in [cross_section(z)[4]]],.003,IRON,5)
        # Front lamp surround and rear light strip.
        m.box(p(.554,.619,2.188),(.399,.115,.105),IRON,.043,GLAZE,rot(side*.214,'Y'))
        m.box(p(.541,.709,-2.219),(.442,.12,.082),0x771B23,.035,GLAZE,rot(-side*.095,'Y'))
        m.box(p(.583,.397,2.203),(.177,.157,.062),IRON,.027,SATIN,rot(side*.17,'Y'))
    m.box((0,.377,2.231),(.947,.164,.054),RUBBER,.021)
    for y in (.34,.39,.44):
        m.box((0,y,2.262),(.934,.011,.008),0x505760)
    m.box((0,.276,-2.213),(1.423,.112,.073),IRON,.026,SATIN)
    for s in (-1,1):
        plate(m,s)
    m.finish(SECTION,ORIGIN,True)


def lights():
    front = Model('Headlights')
    rear = Model('Taillights')
    for s in (-1,1):
        front.box((s*.554,.626,2.233),(.353,.055,.027),0xE9F2FF,.012,rot=rot(s*.214,'Y'))
        front.box((s*.723,.59,2.2),(.023,.094,.025),0xCEDFF7,.011)
        rear.box((s*.553,.731,-2.26),(.415,.037,.021),0xFF1D0B,.009,rot=rot(-s*.095,'Y'))
        rear.box((s*.583,.682,-2.261),(.266,.027,.021),0xF51C12,.008,rot=rot(-s*.095,'Y'))
    rear.box((0,.734,-2.26),(.723,.016,.01),0xD50D0A)
    front.finish(SECTION,ORIGIN)
    rear.finish(SECTION,ORIGIN)


def wheel():
    m = Model('CarWheel')
    m.loft([(0,x,0,r,r) for x,r in [
        (-.108,.266),(-.097,.307),(-.078,.323),(-.054,.329),
        (.058,.329),(.083,.318),(.099,.298),(.107,.269),(.107,.212)]],
        0x24252A,24,(.69,.07),axis=rot(-pi/2,'Z'))
    m.rod((.10,0,0),(.108,0,0),.219,IRON,24,SATIN)
    m.rod((.109,0,0),(.112,0,0),.164,0x41494E,16,SATIN)
    m.rod((.111,0,0),(.121,0,0),.061,STEEL,12,CHROME)
    m.tube([(.111,.214*cos(tau*k/28),.214*sin(tau*k/28)) for k in range(28)],.01,STEEL,6,CHROME,loop=True)
    for i in range(5):
        a = tau*i/5
        for s in (-1,1):
            b = a+.22*s
            m.rod((.118,.044*cos(a),.044*sin(a)),(.116,.208*cos(b),.208*sin(b)),
                  [.018,.012],0xAFBDC4,5,CHROME)
        m.rod((.119,.042*cos(a),.042*sin(a)),(.124,.042*cos(a),.042*sin(a)),.008,IRON,5)
    m.finish(SECTION,(ORIGIN[0]+.795,RADIUS,ORIGIN[2]+AXLE))


def create():
    body()
    wheel()
    lights()
