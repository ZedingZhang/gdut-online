"""Residence details, traced by eye from the University Town photo album.

+z is outwards. A laundry module is 3.60 m nominal; its neighbour is reflected
across the wet wall. Balcony slabs and roof apertures follow each GIS footprint
in the game. The linked preview below shows a typical seven-storey wing.
"""
from math import sin, cos, tau, sqrt

from architecture import DORM, LAMP, camera, copy_at, part
from studio import tint
from mesh import Model, ENAMEL, PAINT, SATIN, STEEL, MATTE, rot

MINT = 0x94B7AB
STEEL_BLUE = 0x5B7877
FRAME = 0x394548
IVORY = 0xECEAE0
PVC = 0xD5D5C8
COAT = (.46, .19)
FABRIC = (.96, .0)
HEIGHT = 3.30
BAY = 3.60


def casement(m, width):
    """Recessed glazed leaf, fanlights and two stays on the upper hopper."""
    mid = .29 + width/2
    for x in (.29, mid, .29+width):
        m.box((x, 1.374, .051), (.071, 2.57, .113), FRAME, finish=COAT)
    for h in (.128, 2.212, 2.634):
        m.box((mid, h, .055), (width, .066, .119), FRAME, finish=COAT)
    m.box((mid+width*.25, .805, .063), (width*.49, .048, .084), FRAME, finish=COAT)
    # Lower edge swung out. Keep the centre open for the lit glass shader.
    for k in (-1, 1):
        x = mid+k*width*.25
        p = .224 if k < 0 else .084
        m.box((x, 2.298, .106+p), (width*.48, .036, .042), 0x526065, finish=SATIN)
        for side in (-1, 1):
            a = x + side*(width*.24-.018)
            m.rod((a, 2.61, .105), (a, 2.298, .106+p), .022, FRAME, 5, COAT, False)
            m.rod((a, 2.362, .091), (a, 2.298, .107+p), .009, STEEL, 4, SATIN, False)
    # Brass lever and sill on the opening leaf.
    m.box((mid-.102, 1.078, .122), (.061, .16, .033), 0xA5A088, finish=SATIN)
    m.box((mid-.15, 1.108, .158), (.164, .035, .06), 0xE5D6B0, finish=SATIN)
    m.box((mid, .122, .135), (width+.085, .067, .105), 0xC6BFAF)
    m.box((mid, 2.831, .034), (.716, .028, .077), 0xB7C0BB)
    for x in (mid-.314, mid+.314):
        m.box((x, 2.76, .079), (.033, .079, .101), FRAME, finish=COAT)


def wet_bay():
    m = Model('LaundryBay')
    casement(m, 2.18)
    # Pipe collars, reducer coupling and short hook for the condensate drain.
    m.rod((2.656, .06, .156), (2.656, 2.957, .156), .059, PVC, 9, COAT, False)
    for y in (.46, 2.558):
        m.box((2.656, y, .071), (.184, .056, .152), 0x8B9896, finish=SATIN)
        m.rod((2.656, y-.022, .156), (2.656, y+.022, .156), .073, STEEL, 8, SATIN)
    m.rod((2.656, .138, .156), (2.656, .24, .156), .071, PVC, 8, COAT)
    m.rod((.123, 2.52, .68), (2.664, 2.52, .68), .023, 0xD8D7CB, 7, SATIN)
    for x in (.304, 2.452):
        m.rod((x, 2.516, .68), (x, 2.94, .68), .016, 0xA9B4B7, 5, SATIN, False)
        m.box((x, 2.92, .68), (.115, .055, .114), FRAME, finish=SATIN)
    # Tiled laundry sink against the shared divider. Two small taps are
    # fed by the same exposed line. Keep the window and door handle clear.
    m.box((2.982, .762, .51), (.598, .156, .762), IVORY)
    m.box((2.982, .843, .51), (.48, .014, .662), 0x809497)
    for x in (2.707, 3.257):
        m.box((x, .883, .51), (.053, .129, .759), IVORY)
    for z in (.152, .871):
        m.box((2.982, .873, z), (.53, .142, .052), IVORY)
        m.box((3.076, .373, z), (.436, .666, .097), 0xCBC8BB)
    m.rod((3.303, .195, .736), (3.303, 1.21, .736), .023, 0x4284A6, 6, COAT, False)
    m.rod((3.303, 1.207, .316), (3.303, 1.207, .745), .022, 0x4284A6, 6, COAT)
    for z in (.336, .697):
        m.tube([(3.303, 1.207, z), (3.124, 1.207, z), (3.097, 1.168, z),
                (3.097, 1.126, z)], .021, STEEL, 5, SATIN)
        m.box((3.206, 1.253, z), (.092, .062, .034), STEEL, finish=SATIN)
    return m


def heat_pump():
    m = Model('HeatPump')
    # Unit on two wall brackets, with separate front fan and side intake.
    for x in (2.537, 3.124):
        m.box((x, 1.981, .248), (.057, .045, .49), STEEL_BLUE, finish=SATIN)
        m.rod((x, 1.753, .012), (x, 1.962, .396), .023, STEEL_BLUE, 4, SATIN, False)
        m.box((x, 1.887, .039), (.088, .306, .048), STEEL_BLUE, finish=SATIN)
    m.box((2.83, 2.299, .264), (.919, .60, .351), 0xD5D3C3, .024, COAT, steps=1)
    m.box((2.827, 2.604, .266), (.92, .024, .362), IVORY, finish=COAT)
    m.box((3.141, 2.309, .445), (.215, .511, .016), 0xEEECDD, finish=COAT)
    for x, w, c in ((3.076, .036, 0xA4583C), (3.15, .106, 0x2B5482)):
        m.box((x, 2.468, .458), (w, .031, .012), c)
    for i in range(6):
        m.box((2.368, 2.247, .134+.044*i), (.013, .35, .021), 0x586466, finish=SATIN)
    x, y = 2.704, 2.297
    m.rod((x, y, .436), (x, y, .452), .252, 0x273133, 20, COAT)
    for i in range(3):
        a = i*tau/3
        m.box((x+.117*cos(a), y+.117*sin(a), .46), (.204, .095, .012),
              0x526061, finish=SATIN, rot=rot(a+.39, 'Z'))
    m.rod((x, y, .458), (x, y, .473), .061, STEEL_BLUE, 10, SATIN)
    for i in range(-5, 6):
        h = i*.044
        w = sqrt(.252**2 - h*h)
        m.rod((x-w, y+h, .477), (x+w, y+h, .477), .0075, 0xCFD1C7, 4, COAT, False)
    for dx in (-.134, .134):
        m.rod((x+dx, y-.216, .479), (x+dx, y+.216, .479), .0086, STEEL, 4, SATIN, False)
    m.tube([(3.09, 2.109, .169), (3.287, 2.105, .19), (3.31, 2.017, .191),
            (3.265, 1.918, .188), (3.176, 1.876, .168), (3.13, 1.868, -.009)],
           .033, 0xCBBDA2, 6, MATTE, False)
    # Mount the outdoor unit on the short divider, blowing sideways,
    # with the bracket backplates touching the wall rather than the glass.
    # Stored points use Blender's (x, -z, y) basis.
    m.points = [(3.51+z, -(.524+x-2.83), y) for x, z, y in m.points]
    return m


def rail():
    m = Model('ResidenceRail')
    for h in (.33, .59, .85, 1.12):
        m.rod((0, h, -.07), (BAY, h, -.07), .04 if h > 1 else .031, MINT, 7, COAT, False)
    for x in (.061, 1.743, 1.857):
        m.rod((x, .09, -.07), (x, 1.121, -.07), .03, MINT, 6, COAT, False)
        m.box((x, .135, -.07), (.078, .091, .079), STEEL_BLUE, finish=COAT)
    m.box((1.8, .091, -.052), (BAY, .039, .143), 0xDFDACD)
    m.box((1.8, -.351, -.048), (BAY, .042, .114), 0xAC9180)
    return m


def louvres():
    m = Model('ServiceLouvre')
    # 26 pitched, two-sided blades. Leave a gap that lets the lamp behind it
    # show through at night. The jambs sit just outside the .73 m service bay.
    for x in (.269, 1.8, 3.333):
        m.box((x, 1.51, .776), (.071, 2.76, .143), 0x485155, finish=COAT)
    for h in (.172, 2.864):
        m.box((1.8, h, .775), (3.08, .066, .125), 0x596163, finish=SATIN)
    for i in range(26):
        y = .237 + i*.1
        m.box((1.8, y, .784), (3.049, .014, .097), 0x727C7C, finish=COAT, rot=rot(.68))
    return m


def end_window():
    m = Model('ResidenceWindow')
    for x in (.402, 1.1, 1.8, 2.5, 3.198):
        m.box((x, 1.642, .771), (.068, 2.073, .084), FRAME, finish=COAT)
    for h in (.651, 2.216, 2.633):
        m.box((1.8, h, .774), (2.85, .068, .111), FRAME, finish=COAT)
    m.box((1.8, .601, .808), (3.057, .084, .236), 0xD0CFBE)
    for h in (1.17, 1.98):
        m.rod((.39, h, .866), (3.21, h, .866), .022, 0x92A6A0, 5, SATIN, False)
    return m


def passage():
    m = Model('ResidencePassage')
    casement(m, 1.99)
    m.box((2.564, 1.764, .023), (.373, .172, .067), 0x386856, finish=COAT)
    m.box((2.565, 1.765, .058), (.234, .022, .008), 0xCCDAC3)
    m.rod((3.443, .08, .117), (3.443, 2.94, .117), .047, 0xE7E5DA, 7, COAT, False)
    for h in (.34, 2.488):
        m.box((3.443, h, .091), (.155, .053, .197), STEEL, finish=SATIN)
    m.rod((1.076, 2.763, .096), (1.493, 2.763, .096), .036, 0xE8F2F1, 6, LAMP)
    return m


def clothes(pants=False):
    """Hanger hook is on the rail. Give the fabric hem folds and a twist."""
    m = Model('DryingPants' if pants else 'DryingTee')
    x, z = 1.38, .68
    m.tube([(x, 2.502, z-.043), (x, 2.548, z-.028), (x, 2.56, z),
            (x, 2.544, z+.036), (x, 2.516, z+.043), (x, 2.449, z),
            (x-.228, 2.352, z-.054), (x, 2.335, z),
            (x+.228, 2.352, z+.054), (x, 2.449, z)],
           .011, STEEL, 5, SATIN, False)
    if pants:
        for side in (-1, 1):
            m.loft([(x+side*.131, 1.398+side*.019, z+side*.048, .092, .037),
                    (x+side*.108, 1.673, z+.044*side-.052, .103, .053),
                    (x+side*.112, 1.868, z+.055*side-.025, .089, .046),
                    (x+side*.103, 2.16, z+.03*side, .116, .068),
                    (x+side*.104, 2.32, z+.022*side, .112, .042)],
                   PAINT, 9, FABRIC, .78)
        m.loft([(x, 2.135, z, .204, .059), (x, 2.278, z, .216, .072),
                (x, 2.36, z, .207, .051)], PAINT, 10, FABRIC, .72)
        m.box((x-.025, 2.326, z+.054), (.041, .028, .022), 0x967951, finish=SATIN)
    else:
        last = None
        for j, (y, w, d) in enumerate(((1.665, .268, .065), (1.72, .263, .054), (2.006, .221, .082),
                                       (2.253, .243, .093), (2.357, .218, .071), (2.414, .103, .047))):
            row = []
            for i in range(18):
                a = tau*i/18
                pleat = .026*sin(6*a+.42*j)*(1-j*.145)
                row.append(m.vert((x+w*cos(a), y+.015*sin(4*a)*(1-j*.15),
                                   z-d*sin(a)+pleat+(.06-.004*j)*cos(a)-.018*sin(j*1.34)), PAINT, FABRIC))
            if last:
                m.join(last, row)
            else:
                m.face(row[::-1], False)
            last = row
        m.face(last, False)
        for side in (-1, 1):
            m.loft([(x+.318*side, 2.139, z+.069*side, .087, .068),
                    (x+.272*side, 2.268, z+.066*side, .094, .074),
                    (x+.213*side, 2.359, z+.048*side, .052, .051),
                    (x+.164*side, 2.38, z+.041*side, .026, .028)], PAINT, 8, FABRIC)
        m.loft([(x, 2.397, z, .112, .052), (x, 2.425, z, .094, .047)],
               0xECEADF, 12, FABRIC)
    return m


def pavilion():
    m = Model('ResidencePavilion')
    # Four tiled uprights. Exposed beams, salmon edge, drip channel and
    # perimeter balustrade above the small stair roof.
    for x in (-2.8, 2.8):
        for z in (-2.85, 2.85):
            m.box((x, 1.368, z), (.48, 2.624, .48), IVORY, .013, steps=1)
            m.box((x, .217, z), (.51, .254, .51), 0xCFCBBB)
        m.box((x, 2.423, 0), (.412, .28, 5.7), 0xE0D6C7)
    for z in (-2.85, 2.85):
        m.box((0, 2.398, z), (6.1, .328, .45), 0xD3CDBA)
        m.box((0, .443, z), (5.6, .709, .176), 0xE1CABA)
        m.box((0, .81, z), (5.6, .065, .206), 0xD6D1BF)
        for h in (1.04, 1.31):
            m.rod((-2.6, h, z), (2.6, h, z), .036, MINT, 6, COAT, False)
        for x in (-1.23, 1.23):
            m.rod((x, .833, z), (x, 1.305, z), .032, STEEL_BLUE, 6, COAT, False)
    m.box((0, 2.726, 0), (8.06, .445, 8.66), PAINT, .024, steps=1)
    m.box((0, 2.492, 0), (8.01, .056, 8.61), 0xD9D2BD)
    m.box((0, 2.955, 0), (8.092, .045, 8.699), 0xB6B4A8)
    for w, d, along in ((3.93, 4.23, True), (4.23, 3.93, False)):
        for s in (-1, 1):
            def pt(x, h):
                return (x, 2.86+h, d*s) if along else (d*s, 2.86+h, x)
            for h in (.33, .59, .85, 1.12):
                m.rod(pt(-w, h), pt(w, h), .04 if h > 1 else .031, MINT, 6, COAT, False)
            for i in range(5):
                a = w*(i*.4-1)
                m.rod(pt(a, .103), pt(a, 1.132), .033, MINT, 6, COAT, False)
    # Curb and handrails at the stair exit, drain with two elbows, strip lights.
    for s in (-1, 1):
        z = 1.257*s
        m.box((-.343, .231, z), (3.693, .29, .159), 0xC0B8A3)
        for x in (-2.115, -.345, 1.433):
            m.rod((x, .376, z), (x, 1.234, z), .043, STEEL_BLUE, 6, COAT, False)
        for y in (.798, 1.218):
            m.rod((-2.125, y, z), (1.452, y, z), .042, MINT, 7, COAT)
        m.box((s*1.76, 2.424, 0), (.195, .09, 1.17), 0x808D89)
        m.box((s*1.76, 2.369, 0), (.13, .046, 1.084), 0xF9EED5, finish=LAMP)
    # Two flights descend through a cut-out in the top slab. The lower level
    # stays inside the core, clear of the end-wall lighting recess.
    m.box((-1.745, -1.657, 0), (.852, .194, 2.377), 0xB8B2A3)
    for k in range(10):
        for x, z, h in ((1.359-k*.282, .596, .09-.165*(k+1)),
                        (-1.179+k*.282, -.596, -1.56-.165*(k+1))):
            m.box((x, h-.108, z), (.285, .216, 1.146), 0xB7B6AC)
            m.box((x+(.113 if z>0 else -.113), h-.002, z), (.038, .017, 1.142), 0x8D887D)
    m.tube([(1.57, 1.061, 0), (-1.247, -.589, 0), (-1.316, -.666, 0),
            (-1.247, -.738, 0), (1.57, -2.324, 0)], .041, MINT, 8, COAT)
    for x, y in ((1.51, 1.008), (-1.242, -.609)):
        m.rod((x, y-.986, 0), (x, y, 0), .035, STEEL_BLUE, 6, COAT, False)
    m.tube([(3.132, .082, 2.85), (3.132, 2.136, 2.85), (3.196, 2.241, 2.85),
            (3.45, 2.39, 2.85), (3.45, 2.53, 2.85)], .066, PVC, 8, COAT, False)
    return m


def create():
    from math import pi
    components = [wet_bay(), heat_pump(), rail(), louvres(), end_window(), passage(),
                  clothes(), clothes(True), pavilion()]
    pending = {m.name: m for m in components}
    placed = {}

    def put(name, pos, angle=0, flipped=False):
        if name in pending:
            obj = part(DORM, pending.pop(name), pos, name in ('HeatPump', 'ResidencePavilion'))
            if angle:
                obj.rotation_euler.z = angle
                obj['assembly_yaw'] = angle
            placed[name] = obj
        else:
            obj = copy_at(placed[name], pos, angle, (-1 if flipped else 1, 1, 1))
        if name == 'ResidencePavilion':
            tint(obj, 0xEE946E)
        elif name.startswith('Drying'):
            dyes = [0x24374B, 0x455773, 0x313335] if name == 'DryingPants' else [
                0xF4F2E3, 0xAC3D37, 0x759CA9, 0xF9D792, 0x253546, 0xB7CBAE, 0xF7EFE3]
            tint(obj, dyes[round(pos[0]*7+pos[1]*3+pos[2]) % len(dyes)])

    # A wing cut down to thirteen bays. The floors are assembly guides only.
    shell = Model('Residence · reference envelope')
    a, d, n = 23.4, 10.8, 13
    for side in (1, -1):
        yaw = 0 if side == 1 else pi
        shell.box((0, 1.52, 7.87*side), (42.6, 3.04, .2), 0xD7CCB3)
        shell.box((side*21.2, 1.52, 0), (.2, 3.04, 15.55), 0xD7CCB3)
        for i in range(-5, 6):
            x = i*BAY
            shell.box((x, 1.56, 7.99*side), (2.85, 1.73, .07), 0x48616A)
            for j in range(-2,3):
                shell.box((x+j*.716, 1.56, 8.04*side), (.052, 1.73, .058), FRAME)
            for h in (.689, 1.98, 2.415):
                shell.box((x,h,8.04*side), (2.91,.061,.097), FRAME)
        for j in range(-2,3):
            shell.box((side*23.86,1.504,j*BAY), (.48,3.02,.48), IVORY)
        for i in range(7):
            shell.box(((i-3)*7.2, 1.504, 10.47*side), (.48, 3, .48), IVORY)
        for i in range(14):
            x = (-a+i*BAY)*side
            shell.box((x, 13, (d+.425)*side), (.285 if i%3 != 2 else .16, 19.65, .9), IVORY)
        for level in range(1, 8):
            y = level*HEIGHT
            cap = 0xF09977 if level >= 3 else 0xD7CDB4
            shell.box((0, y-.138, side*(d-3.25)), (2*a+2.2, .45, 8.7), cap)
            mid = side*(a-3.25)
            if level == 7:
                # Return flights rise through the roof between the beams.
                cx = side*(a-5.1)
                for x0,x1 in ((mid-4.35,cx-2.165),(cx+1.5,mid+4.35)):
                    shell.box(((x0+x1)/2,y-.138,0),(x1-x0,.45,6.4),cap)
                for end in (-1,1):
                    shell.box((cx-.3325,y-.138,end*2.195),(3.665,.45,2.01),cap)
            else:
                shell.box((mid,y-.138,0),(8.7,.45,6.4),cap)
            for j in range(13):
                put('ResidenceRail', ((-a+j*BAY)*side, y, (d+1.1)*side), yaw)
            for j in range(6):
                put('ResidenceRail', ((a+1.1)*side, y, side*(d-j*BAY)), side*pi/2)
            if level == 7:
                continue
            for j in range(6):
                x = a*side
                put('ResidencePassage', (x, y, (d-j*BAY)*side), side*pi/2)
                shell.box((x, y+1.5, (d-(j+.5)*BAY)*side), (.054, 3, BAY), 0xD2C8B3)
                shell.box((x+.032*side, y+1.38, (d-j*BAY-1.285)*side), (.026, 2.48, 1.95), 0x546C75)
            for j in range(n):
                wall = (j%3 == 0)
                flip = j%3 == 2
                x = (-a+j*BAY)*side
                pos = (x+(side*BAY if flip else 0), y, d*side)
                shell.box((x+1.8*side, y+1.5, (d+(.695 if wall else -.035))*side),
                          (BAY, 3, .064), 0x4B5A5B if wall else 0xE4DFCF)
                if wall:
                    put('ResidenceWindow' if j in (0, n-1) else 'ServiceLouvre', pos, yaw)
                    continue
                shell.box((x+(2.22 if flip else 1.38)*side, y+1.39, (d+.006)*side),
                          (2.14, 2.52, .026), 0x56707A)
                put('LaundryBay', pos, yaw, flip)
                put('HeatPump', pos, yaw, flip)
                if (j+level)%4:
                    pants = (j+level)%2 and (j > 2 or level > 1)
                    put('DryingPants' if pants else 'DryingTee', pos, yaw, flip)
        put('ResidencePavilion', ((a-5.1)*side, HEIGHT*7, 0))
    assert not pending
    part(DORM, shell, reference=True)
    camera(DORM, (51, 25, 56), (1, 11.5, 2), 38)
