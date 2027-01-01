"""Raised metal lettering. Centre lines with variable stroke widths, in a
100-unit em square. No font files or photographic textures are required.
"""
from math import hypot
from mesh import Model

GOLD = (.455, .95)
EDGE = (.43, .51)


def stroke(m, points, offset, scale, z, angular=False):
    # Cross sections follow a Catmull–Rom centreline. The bright nose folds
    # back into a darker brass wall and a narrow neck bolted to the backing.
    ox, oy = offset
    def sample(i, t):
        a, b = points[max(0, i-1)], points[i]
        c, d = points[i+1], points[min(i+2, len(points)-1)]
        u = 1-t
        return [v+(w-v)*t*t*(3-2*t)+.5*u*t*((w-x)*u-(y-v)*t)
                for x, v, w, y in zip(a, b, c, d)]
    path = []
    for i in range(len(points)-1):
        count = 1 if angular or len(points)==2 else 5
        for j in range(count):
            path.append(sample(i, j/count))
    path.append(points[-1])
    prev = None
    for j, (x, y, w) in enumerate(path):
        a, b = path[max(0, j-1)], path[min(len(path)-1, j+1)]
        dx, dy = b[0]-a[0], a[1]-b[1]
        n = max(.0001, hypot(dx, dy))
        dx, dy = dx/n, dy/n
        width = max(w*.5, .42)*scale
        ring = []
        # Looking at the front, the profile runs right-to-left along its face.
        for f, depth, c, surface in [(-1, -.14, 0x90532C, EDGE), (-1, -.017, 0xC48634, EDGE),
                                     (-.87, 0, 0xFFD378, GOLD), (.87, 0, 0xF2C254, GOLD),
                                     (1, -.017, 0xE8A744, EDGE), (1, -.14, 0x83461C, EDGE)]:
            p = (ox+(x-50)*scale-dy*width*f, oy+(50-y)*scale+dx*width*f, z+depth)
            ring.append(m.vert(p, c, surface))
        if prev:
            m.join(ring, prev, False)
        else:
            m.face(ring, False)
        prev = ring
    m.face(prev[::-1], False)


# The front loggia uses widely spaced, free-standing characters above its sill.
TITLE = [
    [ # 图
        [(10,15,2),(15,21,7),(15,62,7),(16,90,8),(17,96,1)],
        [(14,20,2),(36,16,6),(75,10,7),(86,13,10),(87,29,7),(86,69,9),(83,89,11),(73,81,1)],
        [(42,23,5),(40,30,7),(23,46,1)],
        [(38,33,3),(56,29,6),(65,30,7),(54,44,6),(39,54,5),(22,61,1)],
        [(33,40,2),(48,45,5),(72,52,9),(80,53,1)],
        [(44,53,2),(51,57,8),(51,62,2)],
        [(34,62,2),(48,66,6),(59,72,8),(60,75,1)],
        [(17,84,2),(34,82,6),(68,78,7),(82,79,2)],
    ],
    [ # 书
        [(25,32,2),(35,32,7),(63,24,7),(70,25,8),(61,46,5)],
        [(6,57,2),(16,60,8),(54,48,5),(82,44,9),(86,51,8),(80,71,10),(73,78,11),(61,65,1)],
        [(38,4,2),(45,9,9),(44,45,8),(42,82,7),(41,97,2)],
        [(68,8,2),(79,13,8),(82,18,6),(73,21,1)],
    ],
    [ # 馆
        [(22,6,2),(24,14,8),(14,31,5),(2,46,1)],
        [(16,32,3),(34,25,7),(36,29,5),(28,39,1)],
        [(19,41,2),(23,46,7),(19,79,7),(20,85,9),(36,68,1)],
        [(57,3,2),(65,9,9),(66,15,3)],
        [(43,19,2),(44,25,7),(39,34,2)],
        [(43,23,3),(62,20,5),(87,16,7),(94,20,8),(84,29,1)],
        [(49,35,2),(52,42,7),(50,79,7),(49,96,3)],
        [(53,37,3),(70,32,6),(79,33,7),(74,48,6)],
        [(52,53,3),(68,49,6),(79,49,4)],
        [(51,66,2),(74,60,6),(85,61,9),(81,79,9),(78,89,2)],
        [(52,85,4),(70,81,6),(84,81,3)],
    ],
]


def title():
    m = Model('LibraryName')
    for j, glyph in enumerate(TITLE):
        for i, path in enumerate(glyph):
            stroke(m, path, ((j-1)*3.15, .025*(1-j)), .021, .16+i*.003)
    for x in (-3.15, 0, 3.15):
        for h in (-.67, .18):
            m.box((x,h,-.082),(.069,.052,.25),0x835A2B)
    return m


# Rectilinear lettering on folded metal fascias. The two characters are
# mounted separately so the number can change from block to block.
TEACH = [
    [(6,19,8),(44,19,8)], [(23,2,9),(23,38,9)], [(1,37,8),(50,37,8)],
    [(49,7,8),(42,21,8),(29,41,8),(14,54,8),(1,59,6)],
    [(16,53,7),(44,53,7),(29,66,8)], [(29,64,8),(29,91,8),(18,91,7)],
    [(2,76,8),(47,68,8)], [(69,3,9),(62,24,9),(50,43,7)],
    [(62,25,9),(98,25,9)],
    [(87,27,10),(81,49,10),(70,68,10),(55,84,9),(39,94,8)],
    [(57,36,8),(63,54,9),(74,74,10),(96,94,9)],
]

NUMBERS = [
    [(28,30),(49,14),(49,91)],
    [(21,33),(22,24),(27,17),(35,12),(47,10),(59,11),(69,16),(74,26),(73,37),
     (69,46),(60,55),(44,66),(33,74),(25,84),(25,86),(80,86)],
    [(22,28),(26,20),(35,13),(44,10),(56,11),(66,15),(72,22),(73,33),
     (69,41),(60,47),(44,49),(61,50),(72,56),(76,67),(74,78),(66,86),(57,90),
     (44,91),(32,88),(24,81),(20,72)],
    [(63,94),(63,9),(59,9),(17,65),(17,67),(83,67)],
    [(75,15),(31,15),(26,49),(36,43),(46,40),(58,41),(68,46),(74,55),(76,65),
     (73,77),(66,85),(55,90),(43,90),(31,86),(23,78),(21,72)],
    [(73,24),(68,17),(59,11),(49,10),(39,12),(30,19),(25,27),(21,40),
     (21,58),(23,73),(28,82),(37,88),(48,91),(60,89),(70,82),(75,73),(75,59),
     (70,49),(60,43),(50,41),(40,43),(31,48),(23,58)],
]


def teaching():
    m = Model('TeachLetter')
    for i, path in enumerate(TEACH):
        stroke(m, path, (0,0), .0135, .145+i*.002, True)
    return m


def numeral(n):
    m = Model('Numeral'+str(n))
    path = [(x,y,14) for x,y in NUMBERS[n-1]]
    stroke(m, path, (0,0), .0153, .146, True)
    return m
