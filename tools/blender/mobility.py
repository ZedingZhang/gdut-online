"""A step-through city bicycle. Pivots follow src/actors/bike.ts."""
from math import cos, sin, tau
from mesh import Model, IRON, STEEL, SATIN, RUBBER, PAINT, CHROME, ENAMEL, rot

BIKE = '03 Bicycle'
REAR = -.52
FRONT = .55
R = .33
PIVOT = .4
HUB = (0,.34,-.05)
PANEL = 0x48515A


def arc(z, a, b, radius, n=28, x=0, y=R):
    return [(x, y+radius*cos(a+(b-a)*j/n), z+radius*sin(a+(b-a)*j/n)) for j in range(n+1)]


def wheel():
    m = Model('CycleWheel')
    def hoop(r, t, x, col, finish):
        m.tube(arc(0,0,tau,r,44,x,0)[:-1],t,col,7,finish,loop=True)
    hoop(.307,.023,0,RUBBER,(.88,0))
    hoop(.281,.012,0,0xC8CDD1,CHROME)
    for s in (-1,1):
        hoop(.302,.0024,s*.0225,0xC1BDAF,SATIN)
        hoop(.323,.002,s*.015,0x343539,(.88,0))
        m.rod((s*.03,0,0),(s*.044,0,0),.037,PANEL,12,SATIN)
        m.rod((s*.041,0,0),(s*.07,0,0),.014,STEEL,8,CHROME)
        m.rod((s*.065,0,0),(s*.076,0,0),.012,IRON,6,CHROME)
    m.rod((-.034,0,0),(.034,0,0),.031,STEEL,18,CHROME)
    for i in range(24):
        a = i*tau/24
        b = a+(.95 if i%4<2 else -.95)
        m.rod((.037*(-1)**i, .03*cos(b), .03*sin(b)), (0,.278*cos(a),.278*sin(a)),
              .00155,0xC4CACC,3,CHROME,False)
    m.rod((0,-.248,0),(0,-.28,0),.004,RUBBER,6)
    m.box((0,.213,0),(.013,.032,.074),0xFAAB2F,.005,ENAMEL)
    m.finish(BIKE, (3.6,R,REAR))


def mudguard(m, z, start, end):
    # Rolled lips along the edges of a curved, hollow fender.
    last = None
    for j in range(29):
        a = start+(end-start)*j/28
        row = []
        for x, r in [(-.038,.352),(-.035,.368),(-.022,.377),(.022,.377),
                     (.035,.368),(.038,.352),(.032,.352),(.026,.365),
                     (.018,.37),(-.018,.37),(-.026,.365),(-.032,.352)]:
            row.append(m.vert((x,R+cos(a)*r,z+sin(a)*r),PAINT,ENAMEL))
        if last:
            m.join(last,row)
        else:
            m.face(row[::-1],False)
        last = row
    m.face(last,False)


def frame():
    m = Model('CycleFrame')
    m.tube([HUB,(0,.36,.05),(0,.417,.151),(0,.545,.259),(0,.779,PIVOT)],
           [.044,.046,.048,.043,.038],PAINT,12,ENAMEL)
    m.rod(HUB,(0,.765,-.174),.027,PAINT,12,ENAMEL)
    m.rod((0,.543,-.111),(0,.752,PIVOT),.016,PAINT,10,ENAMEL)
    m.rod((0,.712,PIVOT),(0,.892,PIVOT),.04,PAINT,14,ENAMEL)
    for h in (.719,.881):
        m.rod((0,h-.003,PIVOT),(0,h+.01,PIVOT),.043,STEEL,12,CHROME)
    for j in range(3):
        y = .527+j*.024
        z = .243+j*.017
        m.rod((0,y,z),(0,y+.011,z+.007),.0445,0xE9E6DC,12,ENAMEL)
    m.rod((0,.753,-.166),(0,.891,-.205),.017,STEEL,12,CHROME)
    m.rod((0,.739,-.169),(0,.771,-.178),.032,IRON,12,SATIN)
    m.box((-.036,.758,-.205),(.013,.019,.061),IRON,.006,SATIN)
    m.rod((-.103,.34,-.05),(.103,.34,-.05),.032,STEEL,10,CHROME)
    for s in (-1,1):
        axle = (s*.054,R,REAR)
        m.tube([axle,(s*.057,.337,-.27),(s*.047,.341,-.128),HUB],.015,PAINT,8,ENAMEL)
        m.tube([axle,(s*.061,.521,-.387),(s*.056,.65,-.265),(0,.707,-.153)],
               [.012,.013,.015,.014],PAINT,8,ENAMEL)
        m.rod(axle,(s*.032,.46,-.854),.0048,STEEL,5,CHROME)
        m.rod(axle,(s*.032,.594,-.764),.0048,STEEL,5,CHROME)
        m.rod((s*.049,.864,-.251),(s*.031,.872,-.125),.006,STEEL,6,CHROME)
    mudguard(m, REAR, -1.48,.89)
    # Rear light, keyed ring lock and chain case.
    m.box((0,.646,-.716),(.134,.062,.057),RUBBER,.013,rot=rot(.48))
    m.box((0,.651,-.745),(.107,.038,.017),0xED3028,.007,ENAMEL,rot=rot(.48))
    m.tube([(-.06,.56,-.382),(-.06,.664,-.382),(-.036,.714,-.382),
            (.035,.714,-.382),(.06,.664,-.382),(.06,.56,-.382)],
           .024,IRON,8,SATIN)
    m.box((0,.685,-.383),(.134,.081,.065),IRON,.021)
    m.box((0,.727,-.383),(.088,.007,.045),0xD6DCE4,.002,SATIN)
    m.rod((-.085,.33,REAR),(-.061,.33,REAR),.045,IRON,15,SATIN)
    m.rod((-.087,.34,-.05),(-.058,.34,-.05),.091,IRON,24,SATIN)
    for y0,y1 in [(.373,.428),(.287,.251)]:
        m.rod((-.074,y0,REAR),(-.074,y1,-.05),.006,0x4D5457,6,SATIN)
    m.box((-.076,.408,-.286),(.031,.044,.501),0x333B40,.009,SATIN,rot=rot(-.115))
    m.box((-.093,.405,-.28),(.003,.008,.36),STEEL,.001,SATIN,rot=rot(-.115))
    m.loft([(0,.858,-.212,.056,.077),(0,.871,-.208,.096,.11),(0,.891,-.213,.101,.113),
            (0,.91,-.218,.096,.115),(0,.921,-.225,.079,.089),(0,.927,-.225,.04,.042)],
           [IRON,IRON,0x4A4D51,RUBBER,RUBBER,0x272A2E],20,power=.74)
    m.oval((0,.897,-.12),(.047,.024,.109),RUBBER,16)
    m.finish(BIKE,(3.6,0,0),True)


def fork():
    m = Model('CycleFork')
    front = FRONT-PIVOT
    mudguard(m, front, -1.41,.91)
    m.rod((0,.8,0),(0,1.067,0),.021,STEEL,12,CHROME)
    m.rod((0,1.052,0),(0,1.088,0),.032,PANEL,12,SATIN)
    m.box((0,.762,.19),(.306,.019,.236),IRON,.007,SATIN)
    m.box((0,.766,.307),(.097,.061,.035),RUBBER,.008)
    m.box((0,.766,.328),(.083,.045,.008),0xF6EBCE,.003,ENAMEL)
    m.box((0,1.102,-.017),(.093,.047,.089),IRON,.012,SATIN)
    m.box((0,1.126,-.018),(.068,.005,.057),0xD9DDD3,.002)
    for s in (-1,1):
        m.tube([(0,.778,0),(s*.046,.738,.018),(s*.055,.56,.07),(s*.055,.394,.112),(s*.055,R,front)],
               [.02,.02,.018,.014,.013],PAINT,9,ENAMEL)
        m.rod((s*.052,R,front),(s*.032,.604,.39),.004,STEEL,5,CHROME)
        m.rod((0,.853,0),(s*.11,.753,.204),.01,IRON,7,SATIN)
        m.tube([(0,1.066,0),(s*.096,1.076,0),(s*.15,1.098,-.074),
                (s*.197,1.1,-.08),(s*.291,1.1,-.08)],.015,STEEL,9,CHROME)
        m.rod((s*.165,1.1,-.08),(s*.305,1.1,-.08),.021,RUBBER,12)
        for j in range(7):
            x = s*(.171+.019*j)
            m.rod((x,1.1,-.08),(x+s*.004,1.1,-.08),.0219,0x47494A,8)
        m.tube([(s*.151,1.1,-.07),(s*.18,1.08,-.027),(s*.268,1.06,-.037)],.008,STEEL,8,CHROME)
        m.tube([(s*.157,1.088,-.027),(s*.089,1.047,.027),(s*.029,.979,.013),
                (s*.031,.915,-.053),(s*.022,.849,-.076),(s*.033,.768,-.015),
                (s*.06,.674,.034),(s*.055,.476,.085)],.0035,RUBBER,5)
        for h,w,d,t in [(.77,.153,.118,.005),(.856,.166,.127,.004),(.978,.18,.142,.007)]:
            m.rod((-w,h,.19+s*d),(w,h,.19+s*d),t,IRON,6,SATIN)
            m.rod((s*w,h,.19-d),(s*w,h,.19+d),t,IRON,6,SATIN)
        for j in range(-6,7):
            t = j/6
            m.rod((.153*t,.768,.19+s*.118),(.18*t,.978,.19+s*.142),.0027,IRON,4,SATIN,False)
            if j%2 == 0:
                m.rod((s*.153,.768,.19+t*.118),(s*.18,.978,.19+t*.142),.0027,IRON,4,SATIN,False)
    m.oval((.132,1.129,-.067),(.03,.017,.031),STEEL,12,6,CHROME)
    m.finish(BIKE,(3.6,0,PIVOT),True)


def drive():
    m = Model('CycleCrank')
    for s in (-1,1):
        m.rod((s*.092,0,0),(s*.092,s*.17,0),[.016,.01],STEEL,9,CHROME)
        m.rod((s*.096,s*.17,0),(s*.156,s*.17,0),.007,PANEL,8,SATIN)
    m.rod((-.108,0,0),(.108,0,0),.015,IRON,10,SATIN)
    m.finish(BIKE,(3.6,HUB[1],HUB[2]))
    m = Model('CyclePedal')
    m.box((0,0,0),(.105,.021,.078),RUBBER,.005)
    for s in (-1,1):
        m.box((0,0,s*.04),(.079,.013,.004),0xFCB435,.001,ENAMEL)
        for j in range(5):
            m.box((-.041+j*.02,.012*s,0),(.005,.004,.069),PANEL,.001)
    m.finish(BIKE,(3.74,.51,-.05),True)


def create():
    frame()
    wheel()
    fork()
    drive()
