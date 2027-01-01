"""The machine that buys: an automatic bureau de change from the late nineties, the cold counterpart of the vending machine in hero.py.

Dark brushed steel, black glass, everything a little thicker than it would have to be. Nothing on it is broken and nobody has ever
been seen cleaning it. Where hands go, and only there, the finish has been rubbed down to bright metal.

What glows, moves or changes is not built here: the sign on top, the screen and the small plate are faces of the sign system (FACES in
src/world/extras.js), the rate board, the lamps, the slip and the stones belong to src/game/exchange.js, and the hatch is a prop of
its own that hangs from its hinge. AT says where all of these are; src/world/extras.js and src/game/exchange.js repeat the numbers
in three.js axes, and test/unit/extras.test.mjs looks whether there is a flat place behind every face.

   blpy pipeline/export_props.py --only exchange,exchange_hatch --merge
"""
import math, random
import bmesh
from mathutils import Vector
from . import core as K
from .registry import prop
from .props_small import label
from .props_equipment import along_x, along_y, bolt, bx, cull, done, loft, louvre, rect, rounded, rring, slab

HW, YB = .475, .290                                             # half the width; the back, which stands against something
CH = .020                                                       # thickness of the two cheeks that hold everything between them
IN = HW-CH-.0015                                                # half the width of what is between them
DOOR, NOSE, GLASS, MOUTH, SIGN = -.243, -.335, -.233, -.205, -.281      # fronts: lower door, console, glass, hatch, sign
SIDE, FRONT, TOUCHED = 'steel', 'steel', 'alu'                  # brushed steel looks as dark as the hall it mirrors; what hands are always on is brighter
AT = dict(glass=(0, 1.512, .906, .560), screen=(.199, 1.512, .470, .520), board=(-.246, 1.512, .380, .520), sign=(0, 1.988, .880, .262),
          hatch=(0, 1.168), opening=(.330, 1.050, 1.168), tray=(0, -.271, .350, .096), plate=(.020, .952, .190, .046), slot=(.290, .952), cup=(-.290, .948))

def _cheek(x):
    """Side of the casing, 20 mm of steel cut to the machine's profile: door, console, glass and sign each step forward or back."""
    P = [(YB, .104), (YB, 2.150), (SIGN-.010, 2.150), (SIGN-.010, 1.838), (GLASS-.012, 1.800), (GLASS-.012, 1.205), (NOSE-.004, 1.046), (NOSE-.004, .872), (DOOR-.008, .815), (DOOR-.008, .104)]
    r = [.006, .014, .018, .014, .020, .045, .020, .016, .030, .006]; return along_x(rounded(P, r, 2)[::-1], x-CH/2, x+CH/2, SIDE, bev=.0032, seg=2)

def _open(o, d, *dirs):
    """Light is kept per corner, and the corners of a panel all lie in its dark gaps. A second outline, d metres further in, lets the middle be as bright as it is."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    for v in dirs:
        f = [f for f in bm.faces if f.normal.dot(Vector(v)) > .995 and f.calc_area() > 4e-4]
        if f: bmesh.ops.inset_region(bm, faces=f, thickness=d, use_even_offset=True, use_boundary=True)
    bm.to_mesh(o.data); bm.free(); o.data.update(); return K.uv_box(o)

def _worn(line, n, wide, seed, mat=TOUCHED):
    """Finish rubbed off an edge. line: (a, b, c) at t = 0 and 1: a point just in front of the edge, the edge, and one just behind it on the
    other face. The patch runs along it and ends raggedly on both faces, widest where the hand goes."""
    R = random.Random(seed); V = []; F = []
    for i in range(n+1):
        t = i/n; a, b, c = [Vector(p).lerp(Vector(q), t) for p, q in zip(*line)]; k = math.sin(math.pi*t)**.6
        for p, f in ((a, wide[0]), (c, wide[1])): d = (p-b).normalized(); V.append(p+d*(.0008+f*k*R.uniform(.35, 1)))
        V += [a, b, c]
    for i in range(n):
        o = lambda q: (i*5+q, i*5+5+q)
        for p, q in ((0, 2), (2, 3), (3, 4), (4, 1)): F.append([o(p)[0], o(p)[1], o(q)[1], o(q)[0]])
    return K.from_data(V, F, mat, None, 'worn', sharp=70)

def _screws(places, y, r=.0062):
    """Security screws: a dome, and a pin in the middle that says: not for you."""
    return [o for x, z in places for o in (K.lathe([(r*1.1, 0), (r*.92, .0014), (0, .0021)], 'steel', 6, (x, y, z), (90, 0, 0)), K.quad(r*.62, r*.62, (x, y-.0023, z), (0, 45, 0), 'void_black'))]

def _cup(x, z, w=.118, h=.084):
    """Where the coins come out: a steel bezel, a dark pocket behind it, and a scoop that keeps them from rolling across the hall."""
    f = lambda d, y: [(x+a, y, z+b) for a, b in K.rrect(w-2*d, h-2*d, .016-min(.008, max(0, d)), 3)]
    back = lambda k, y, dz: [(x+a*k, y, z+b*k+dz) for a, b in K.rrect(w-.024, h-.024, .010, 3)][::-1]
    out = [loft([f(0, NOSE), f(.0010, NOSE-.0040), f(.0030, NOSE-.0054), f(.0092, NOSE-.0054), f(.0112, NOSE-.0036), f(.0122, NOSE+.0060)], 'steel', 40, cap0=False, cap1=False)]
    o = loft([back(1, NOSE+.005, 0), back(.94, NOSE+.040, .001), back(.72, NOSE+.060, .004)], 'steel_dark', 40, cap0=False); o.data.flip_normals(); K.set_mat(o, 'void_black', [max(range(len(o.data.polygons)), key=lambda i: len(o.data.polygons[i].vertices))]); out.append(K.shade(o, 40))
    n = 8; R = lambda q, d: [(x+(w/2-.0125-d*.3)*math.cos(t)*(1 if 0 < k < n else 1), NOSE-.0040-q*math.sin(t)**.7, z-.006-(h/2-.018)*(1-d)*(1 if d < .9 else 0)*math.sin(t)**.5) for k, t in ((k, math.pi*k/n) for k in range(n+1))]
    lip = [[(px, py, z-.0035) for px, py, _ in R(.0210, 0)], [(px, py-.0006, z-.0060) for px, py, _ in R(.0222, 0)], [(px, py, z-.0180) for px, py, _ in R(.0200, 0)], [(px, NOSE-.0040-(NOSE-.0040-py)*.45, z-h/2+.0105) for px, py, _ in R(.0200, 0)], [(px, NOSE-.0036, z-h/2+.0070) for px, py, _ in R(.0200, 0)]]
    out.append(loft(lip, 'steel', 60, cap0=False, cap1=False, closed=False)); o = loft([[(px, NOSE-.0040-(NOSE-.0040-py)*.90, pz) for px, py, pz in l][::-1] for l in lip[:3]], 'steel_dark', 60, cap0=False, cap1=False, closed=False); out.append(o); return out

@prop('exchange', lod=.30, ao=.50)
def exchange():
    """Automatic bureau de change, .95 x .63, 2.15 high, used from the front: console with tray and hatch at 1.05, black glass above it, a lit
    sign on top. Empty glass: screen, rates and lettering come from the engine; AT in this file says where they go."""
    P = [_cheek(s*(HW-CH/2)) for s in (-1, 1)]
    # ---- what it stands on: a plate that is larger than it needs to be, six bolts, and a plinth set back for the toes
    P += [slab(K.rrect(1.010, .600, .012, 2), .010, 'steel_dark', bev=.0025, caps='t'), bx((.905, .490, .096), (0, .012, .010), 'paint_dark', .003, 'tb')]; K.xform(P[-2], (0, .005, 0))
    P += [q for x in (-.4885, .4885) for y in (-.255, .0, .265) for q in (K.lathe([(.0155, 0), (.0150, .0018), (.0100, .0020)], 'steel', 10, (x, y, .010)), K.lathe([(.0100, .0018), (.0100, .0092), (.0085, .0104), (.0046, .0104), (0, .0104)], 'steel', 6, (x, y, .010), (0, 0, 17*x*y*9), sharp=25))]
    # ---- core: closes the back and the top, and is what one sees through the gaps
    P += [bx((2*IN, .470, 1.70), (0, .050, .104), 'void_black', 0, 'tblrk'), bx((2*IN+.002, .006, 2.030), (0, YB-.004, .108), 'steel_dark', 0, 'tbf'), K.xform(slab(rounded([(-IN, SIGN+.004), (IN, SIGN+.004), (IN, YB), (-IN, YB)], .002, 1), .010, 'steel_dark', bev=.002, caps='t'), (0, 0, 2.136))]
    # ---- lower door, 3 mm gaps all round, a fold along its lower edge, and a lock nobody has the key for
    P.append(_open(along_y(rounded(rect(2*IN-.006, .692, 0, .461), .004, 1), DOOR, DOOR+.030, FRONT, bev=.0035, seg=2, caps='t'), .040, (0, -1, 0)))
    P += _screws([(x, z) for x in (-.425, .425) for z in (.142, .782)], DOOR)
    P += [K.xform(K.join([K.lathe([(.021, 0), (.021, .0030), (.0185, .0045), (.0125, .0048)], 'steel', 14), K.lathe([(.0125, .0048), (.0125, .0030), (0, .0030)], 'steel_dark', 14), K.box((.0022, .0100, .0006), (0, 0, .0033), 'void_black')]), (.385, DOOR, .462), (90, 0, 14))]
    P += [louvre(.520, .088, 7, (0, DOOR-.0012, .196), mat='steel_dark')]+[K.box((w, .0050, h), (x, DOOR-.0012, z), 'steel_dark', .0016) for w, h, x, z in ((.540, .010, 0, .145), (.540, .010, 0, .247), (.010, .100, -.265, .196), (.010, .100, .265, .196))]
    R = random.Random(5)                                         # shoes and trolleys: few, because it is new compared with everything around it
    P += [K.quad(l, .0011, (x, DOOR-.0003, z), (0, a, 0), 'steel') for l, x, z, a in ((.052, -.335, .322, 7), (.024, -.318, .309, 3), (.036, -.190, .288, -5), (.019, .372, .334, 11), (.030, .221, .274, 2))]
    # ---- console: a folded front with a cup for coins and a slot for the slip let into it
    cx, cz = AT['cup']; sx, sz = AT['slot']; circ = [(cx+a, cz+b) for a, b in K.rrect(.100, .066, .010, 2)]; hole = [(sx+a, sz+b) for a, b in K.rrect(.112, .020, .004, 2)]
    P.append(_open(along_y([(-IN, .862), (IN, .862), (IN, 1.040), (-IN, 1.040)], NOSE, NOSE+.010, FRONT, holes=(circ, hole), caps='t'), .010, (0, -1, 0)))
    P += _cup(cx, cz)
    P += [along_y(rounded(rect(.140, .046, sx, sz), .006, 2), NOSE-.0040, NOSE+.001, 'plastic_black', bev=.0016, holes=([(sx+a, sz+b) for a, b in rect(.096, .0052)],), caps='t'), K.quad(.110, .018, (sx, NOSE+.014, sz), mat='void_black')]
    P.append(K.from_data([(-IN, NOSE+.003, .862), (IN, NOSE+.003, .862), (IN, DOOR+.004, .812), (-IN, DOOR+.004, .812)], [[0, 3, 2, 1]], 'steel_dark', smooth=False))                         # its underside
    P += _screws([(x, z) for x in (-.436, .436) for z in (.884, 1.014)]+[(-.130, .952), (.170, .952)], NOSE, .0050)
    # ---- its top, rounded over in front, with the tray pressed into it; and the steel mouth behind that
    tx, ty, tw, td = AT['tray']; T = [(tx+a, ty+b) for a, b in K.rrect(tw, td, .020, 4)]; y1 = MOUTH+.004
    P.append(_open(K.xform(slab([(-IN, NOSE+.008), (IN, NOSE+.008), (IN, y1), (-IN, y1)], .004, FRONT, holes=(T,), caps='t'), (0, 0, 1.0445)), .0025, (0, 0, 1)))
    P.append(loft([[(x, NOSE+.0080*(1-math.sin(a)), 1.0405+.0080*math.cos(a)) for a in (math.pi/2*i/4 for i in range(5))] for x in (-IN, IN)], FRONT, 50, cap0=False, cap1=False, closed=False))
    ring = lambda d, z: [(tx+a, ty+b, z) for a, b in K.rrect(tw-2*d, td-2*d, max(.006, .020-d), 4)]
    P.append(loft([ring(-.0070, 1.0487), ring(-.0060, 1.0502), ring(-.0015, 1.0502), ring(.0015, 1.0475), ring(.0060, 1.0395), ring(.0150, 1.0365)], TOUCHED, 50, cap0=False))
    ow, oz0, oz1 = AT['opening']; hole = [(a, (oz0+oz1)/2+b) for a, b in K.rrect(ow, oz1-oz0, .010, 3)]
    P.append(_open(along_y([(-IN, 1.0200), (IN, 1.0200), (IN, 1.228), (-IN, 1.228)], MOUTH, MOUTH+.008, FRONT, holes=(hole,), caps='t'), .010, (0, -1, 0)))
    frame = lambda d, y: [(a, y, (oz0+oz1)/2+b) for a, b in K.rrect(ow+2*d, oz1-oz0+2*d, .010+max(0, d), 3)]
    P.append(loft([frame(.0240, MOUTH), frame(.0228, MOUTH-.0052), frame(.0200, MOUTH-.0070), frame(.0060, MOUTH-.0070), frame(.0042, MOUTH-.0052)], TOUCHED, 40, cap0=False, cap1=False))
    P.append(loft([frame(.0062, MOUTH-.0066), frame(.0035, MOUTH-.0092), frame(-.0010, MOUTH-.0078), frame(-.0025, MOUTH-.0020), frame(-.0008, MOUTH+.0060)], 'rubber_black', 60, cap0=False, cap1=False))      # the lip
    P += _screws([(x, z) for x in (-.1775, .1775) for z in (1.064, 1.154)], MOUTH-.0070, .0044)
    # inside: a chute that leads down and back. One should not be able to see where
    c0, c1 = frame(.0, MOUTH+.005)[::-1], [(a*.96, MOUTH+.210, (oz0+oz1)/2-.030+b*.86) for a, b in K.rrect(ow, oz1-oz0, .010, 3)][::-1]; o = loft([c0, c1], 'steel_dark', 30, cap0=False); o.data.flip_normals(); P.append(K.shade(o, 30)); K.set_mat(o, 'void_black', [max(range(len(o.data.polygons)), key=lambda i: o.data.polygons[i].vertices.__len__())])
    # ---- black glass in a steel frame; a raised bezel where the screen is
    gx, gz, gw, gh = AT['glass']; g0, g1 = gz-gh/2, gz+gh/2
    P.append(along_y(rounded(rect(gw-.006, gh-.006, gx, gz), .003, 1), GLASS, GLASS+.008, 'screen_black', bev=.0016, caps='t'))
    P += [bx((2*IN, .030, .011), (0, GLASS+.009, z), 'steel_dark', .0022, 'k') for z in (g0-.0095, g1-.0015)]
    sx, sz, sw, sh = AT['screen']; rim = lambda d, y: [(sx+a, y, sz+b) for a, b in K.rrect(sw+2*d, sh+2*d, .006+max(0, d), 3)]
    P.append(loft([rim(.0125, GLASS-.0008), rim(.0118, GLASS-.0048), rim(.0100, GLASS-.0062), rim(.0045, GLASS-.0062), rim(.0030, GLASS-.0008)], 'steel_dark', 40, cap0=False, cap1=False))
    # ---- between glass and sign: a dark rail with a speaker behind slits and a hole that looks at whoever stands there
    P.append(bx((2*IN, .020, .034), (0, GLASS+.006, 1.806), 'steel_dark', .002, 'kb')); P += [K.quad(.0022, .018, (-.300+.0075*i, GLASS-.0044, 1.823), mat='void_black') for i in range(14)]
    P.append(K.xform(K.join([K.lathe([(.0150, 0), (.0150, .0022), (.0128, .0036), (.0092, .0030), (.0080, .0004)], 'steel', 14), K.lathe([(.0084, .0006), (.0060, .0026), (0, .0034)], 'screen_black', 10)]), (sx, GLASS-.0040, 1.823), (90, 0, 0)))
    # ---- the box of the sign, which hangs over a little, and the strip under it that lights the glass
    bx_, bz, bw, bh = AT['sign']; z0, z1 = bz-bh/2, bz+bh/2; rim = lambda d, y: [(bx_+a, y, bz+b) for a, b in K.rrect(bw+2*d, bh+2*d, .004, 2)]
    P.append(loft([rim(.0135, SIGN+.030), rim(.0135, SIGN-.0010), rim(.0120, SIGN-.0030), rim(.0025, SIGN-.0030), rim(.0008, SIGN+.0010)], 'steel_dark', 40, cap0=False, cap1=False)); P.append(K.quad(bw+.002, bh+.002, (bx_, SIGN, bz), mat='void_black'))
    P.append(K.from_data([(-IN, SIGN+.004, z0-.0125), (IN, SIGN+.004, z0-.0125), (IN, GLASS, z0-.0125), (-IN, GLASS, z0-.0125)], [[0, 3, 2, 1]], 'steel_dark', smooth=False)); P.append(K.quad(.760, .0090, (0, (SIGN+GLASS)/2, z0-.0131), (90, 0, 0), 'em_white'))
    # ---- forty million hands: the front edge of the console on both sides of the tray, its near rim, the cheeks where one holds on
    e = lambda x: ((x, NOSE-.0004, 1.0370), (x, NOSE+.0020, 1.0472), (x, NOSE+.0090, 1.0491)); P += [_worn((e(-.205), e(.160)), 22, (.0105, .0050), 3), _worn((e(.215), e(.262)), 5, (.004, .002), 9)]
    for s, a, b, seed in ((1, .965, 1.035, 4), (-1, .985, 1.030, 7)): f = lambda z: ((s*(HW-.0035), NOSE-.0044, z), (s*(HW-.0006), NOSE-.0030, z), (s*(HW+.0004), NOSE+.0012, z)); q = (f(b), f(a)) if s > 0 else (f(a), f(b)); P.append(_worn(q, 7, (.006, .009), seed))
    # ---- sides: a vent, rivets along the back, the number under which it is not in the books
    for s in (-1, 1):
        P += [K.xform(louvre(.200, .120, 8, (0, 0, 0), mat='steel_dark'), (s*(HW+.0008), .085, 1.560), (0, 0, 90*s))]+[K.xform(K.lathe([(.0048, 0), (.0042, .0014), (0, .0020)], 'steel', 6), (s*HW, .262, z), (0, 90*s, 0)) for z in (.20, .62, 1.04, 1.46, 1.88)]
    P.append(label('asset', .062, .0243, (HW+.0007, .170, .300), (0, 0, 90)))
    return done(P)

@prop('exchange_hatch', lod=.5, ao=.06, ground=False, solid=False)
def exchange_hatch():
    """Hatch of `exchange`, .326 x .114, hanging from its hinge at the origin; it swings inwards. A pressed steel flap with a rubber lip."""
    w, h = .326, .1135; z = -h/2; f = lambda d, y: [(a, y, z+b) for a, b in K.rrect(w-2*d, h-2*d, .007, 3)]
    P = [loft([f(0, .0060), f(0, .0010), f(.0012, 0), f(.0120, 0), f(.0150, .0026), f(.0230, .0026)], TOUCHED, 40, cap0=True), K.cyl(.0042, w-.012, (-w/2+.006, .0045, -.0015), 'steel_dark', 8, rot=(0, 90, 0))]
    P.append(along_x(rounded([(-.0030, -h-.0015), (.0085, -h-.0015), (.0085, -h+.0075), (-.0030, -h+.0075)], .0028, 2), -w/2+.001, w/2-.001, 'rubber_black', caps='tb'))
    return done(P)
