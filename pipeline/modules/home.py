"""Home, at fourteen minutes past three. A hallway, a living room with an open kitchen, a lamp somebody left on.

        x  -5.2                -1.1        1                3            5.2
 y  3.3                          | palm    [ books ]                 lamp |
         ________________________|                          rug   [sofa  ||= window
    1.3 |  console, key  moon                                table [      ||=
        D  arrive  ->                 ->        rest            [        | 
   -0.6 |__suitcase__coats__shoes|                                  clock, radiator
                                 |        table, two chairs               |
   -2.7                          |fridge [ sink  ==hood== mug, milk ]    door
Nothing here is strange. The five things the Machine sells are where such things are: the key in the bowl, the mug and the milk under
the hood, the moon in its socket by the floor, one slipper beside the other.
"""
import bpy, math, random
from kit import core as K, proplib as PL
from kit.module import Module
from modules.lounge import aim, cut, grain, wood, slab, turn, loft, lamp, drape, dining_chair
HX0, HY0, HY1 = -5.2, -.60, 1.30                # hallway
PX, LX0, LX1, LY0, LY1 = -1.22, -1.10, 5.2, -3.3, 3.3   # partition (hall side), living room
OY0, OY1, OZ, HT = -.45, 1.15, 2.2, 2.5         # opening between them; ceiling
WY0, WY1, WZ0, WZ1 = .90, 2.40, 1.02, 2.16      # window in the east wall
WARM, SOFT, DAWN, TAU = (1,.74,.46), (1,.66,.36), (.62,.78,1.0), 2*math.pi
OAK, WHITE, WALL = 'wood_oak', 'paint_white', 'plaster_warm'
X, Y, Z, NX, NY, NZ = (1,0,0), (0,1,0), (0,0,1), (-1,0,0), (0,-1,0), (0,0,-1)

# ------------------------------------------------------------------------------------------------------------ shell
def wall(m, axis, c, a0, a1, face, mat=WALL, holes=(), z0=0, z1=HT, dens=.8):
    """One sheet of plaster with openings (a0, a1, z0, z1), in one piece so that its light has no seams."""
    A = sorted({a0, a1, *[q for h in holes for q in h[:2]]}); C = sorted({z0, z1, *[q for h in holes for q in h[2:]]}); n = len(A)
    V = [(a, c, z) if axis == 'x' else (c, a, z) for z in C for a in A]; F = []; e = 1e-6
    for j in range(len(C)-1):
        for i in range(n-1):
            if any(h[0]-e <= A[i] and A[i+1] <= h[1]+e and h[2]-e <= C[j] and C[j+1] <= h[3]+e for h in holes): continue
            f = [j*n+i, j*n+i+1, (j+1)*n+i+1, (j+1)*n+i]; F.append(f if (face < 0) == (axis == 'x') else f[::-1])
    k = 0 if axis == 'x' else 1; m.add(K.from_data(V, F, mat, [[(V[i][k], V[i][2]) for i in f] for f in F], 'wall', smooth=False), dens)
def skirt(m, axis, c, a0, a1, face):
    rot = (0 if face < 0 else 180) if axis == 'x' else (90 if face > 0 else -90); q = (a0+a1)/2; m.add(turn(cut(K.box((a1-a0,.015,.085), (0,-.0075,.0425), WHITE), Y, NZ), (q,c,0) if axis == 'x' else (c,q,0), rot), .8)
def boards(m, x0, y0, x1, y1, seed):
    """Oak floor boards along x. All corners are shared, so the light map stays in one piece; only the grain jumps from board to board."""
    R = random.Random(seed); ny = round((y1-y0)/.135); nx = round((x1-x0)/.45); V = [(x0+(x1-x0)*i/nx, y0+(y1-y0)*j/ny, 0) for j in range(ny+1) for i in range(nx+1)]; F = []; U = []; lines = []
    for j in range(ny):
        i = 0; first = R.randint(1,4)
        while i < nx:
            n = min(nx-i, first if i == 0 else R.randint(3,5)); du, dv = R.uniform(0,1.6), R.uniform(0,1.6)
            for q in range(i, i+n): f = [j*(nx+1)+q, j*(nx+1)+q+1, (j+1)*(nx+1)+q+1, (j+1)*(nx+1)+q]; F.append(f); U.append([(V[v][0]+du, V[v][1]+dv) for v in f])
            i += n
            if i < nx: x = x0+(x1-x0)*i/nx; lines.append((x-.0012, y0+(y1-y0)*j/ny, x+.0012, y0+(y1-y0)*(j+1)/ny))
        if j: y = y0+(y1-y0)*j/ny; lines.append((x0, y-.0011, x1, y+.0011))
    m.add(K.from_data(V, F, OAK, U, 'boards', smooth=False), 1.0); m.detail([K.floor_quad(a, b, c, d, .0012, 'void_black') for a, b, c, d in lines])
def casing(m, w, h, loc, rot, t=.075):
    """Painted architrave round an opening w x h, on a wall that faces -y before it is turned."""
    m.add(turn([cut(K.box((t,.020,h+t), (s*(w/2+t/2),-.010,(h+t)/2), WHITE, .004), Y, NZ) for s in (-1,1)]+[cut(K.box((w,.020,t), (0,-.010,h+t/2), WHITE, .004), Y, X, NX)], loc, rot), 1.2)
def door(m, w, h, loc, rot, mat, front=False, side=1):
    """A closed panelled door in its frame, hung on a wall that faces -y before it is turned."""
    casing(m, w+.03, h+.015, loc, rot); m.detail(turn([K.quad(w+.03, h+.015, (0,-.002,(h+.015)/2), mat='void_black')], loc, rot)); m.add(turn([grain(K.quad(w, h-.008, (0,-.012,h/2+.004), mat=mat), 'z')], loc, rot), 1.0); D = []; P = []
    for zc, ph in ((.52,.62),(1.45,.98)) if not front else ((.42,.46),(1.05,.52),(1.68,.50)):
        for s in (-1,1): a = w/2-.165; cx = s*(w/4-.028); b = .013; P += [K.box((a,.008,b), (cx,-.015,zc+e*(ph/2-b/2)), mat, .003) for e in (-1,1)]+[K.box((b,.008,ph-2*b), (cx+e*(a/2-b/2),-.015,zc), mat, .003) for e in (-1,1)]
    m.detail(turn(P, loc, rot)); x = side*(w/2-.065); steel = 'brass' if front else 'steel'
    D += [K.box((.040,.008,.215), (x,-.020,1.03), steel, .003), K.tube([(x,-.022,1.075),(x,-.066,1.075),(x-side*.125,-.066,1.075)], .0088, steel, 10, .014), K.cyl(.0085,.008,(x,-.022,.985),steel,12,rot=(90,0,0))]
    D += [K.cyl(.008,.09,(-side*(w/2+.010),-.022,z),steel,8) for z in (.25,h-.32)]
    if front: D += [K.cyl(.011,.008,(0,-.022,1.52),steel,14,rot=(90,0,0)), K.box((.27,.010,.055),(0,-.021,.78),steel,.004), K.box((.055,.026,.085),(x,-.030,1.34),steel,.006), K.cyl(.013,.030,(x,-.040,1.34),steel,12,rot=(90,0,0))]
    m.detail(turn(D, loc, rot))
def switch(m, loc, rot, socket=False):
    P = [K.box((.082,.009,.082), (0,-.0045,0), 'plastic_white', .003, 2)]; P += [K.cyl(.0215,.002,(0,-.009,0),'plastic_grey',18,rot=(90,0,0))] if socket else [K.box((.056,.007,.056), (0,-.010,0), 'plastic_white', .002, 1, (3,0,0))]; m.detail(turn(P, loc, rot))

def shell(m):
    boards(m, HX0, HY0, LX0, HY1, 5); boards(m, LX0, LY0, LX1, LY1, 7)
    m.add(K.floor_quad(HX0,HY0,PX,HY1,HT,'plaster_white',down=True), .55); m.add(K.floor_quad(LX0,LY0,LX1,LY1,HT,'plaster_white',down=True), .6)
    e = .02; a, b = -.2, HT+.2; m.add([K.box((x1-x0,y1-y0,z1-z0), ((x0+x1)/2,(y0+y1)/2,(z0+z1)/2), 'void_black') for x0, y0, z0, x1, y1, z1 in ((-5.8,HY1+e,a,PX-e,3.8,b),(-5.8,-3.8,a,PX-e,HY0-e,b),(-5.8,HY0-e,a,HX0-e,HY1+e,b),(PX-e,LY1+e,a,5.42,3.8,b),(PX-e,-3.8,a,5.42,LY0-e,b),
        (LX1+e,LY0-e,a,5.42,WY0-e,b),(LX1+e,WY1+e,a,5.42,LY1+e,b),(LX1+e,WY0-e,a,5.42,WY1+e,WZ0-.03),(LX1+e,WY0-e,WZ1+e,5.42,WY1+e,b))], .02)          # solid ground around the rooms: light probes out there would count as rooms without light and darken everything near a wall
    hole = (OY0,OY1,0,OZ); wall(m,'x',HY1,HX0,PX,-1); wall(m,'x',HY0,HX0,PX,1); wall(m,'y',HX0,HY0,HY1,1); wall(m,'y',PX,HY0,HY1,-1,holes=[hole])
    wall(m,'y',LX0,LY0,LY1,1,holes=[hole]); wall(m,'x',LY1,LX0,LX1,-1); wall(m,'x',LY0,LX0,LX1,1); wall(m,'y',LX1,LY0,LY1,-1,holes=[(WY0,WY1,WZ0,WZ1)])
    c, w, d = (OY0+OY1)/2, OY1-OY0, LX0-PX                                 # lining of the opening
    m.add([K.box((d+.004,.022,OZ), ((PX+LX0)/2,y,OZ/2), WHITE, .003) for y in (OY0+.011,OY1-.011)]+[K.box((d+.004,w,.022), ((PX+LX0)/2,c,OZ-.011), WHITE, .003)], .5); casing(m, w-.02, OZ-.01, (LX0,c,0), 90); casing(m, w-.02, OZ-.01, (PX,c,0), -90)
    for a, b in ((HX0,PX),): skirt(m,'x',HY1,a,b,-1); skirt(m,'x',HY0,a,b,1)
    skirt(m,'x',LY1,LX0,LX1,-1); skirt(m,'y',LX0,LY0,OY0-.075,1); skirt(m,'y',LX0,OY1+.075,LY1,1); skirt(m,'y',LX1,-1.80,LY1,-1); skirt(m,'y',LX1,LY0,-2.85,-1); skirt(m,'x',LY0,3.0,LX1,1)
    door(m, .92, 2.06, (HX0,.35,0), 90, 'wood_walnut', True); door(m, .84, 2.04, (LX1,-2.32,0), -90, WHITE, False, -1)
    switch(m, (HX0,-.42,1.08), 90); switch(m, (LX0,1.42,1.08), 90); switch(m, (LX1,-1.68,1.08), -90); switch(m, (3.35,LY1,.30), 0, True); switch(m, (2.55,LY0,1.12), 180, True)

# ---------------------------------------------------------------------------------------------------------- window
def window(m):
    y0, y1, z0, z1, d = WY0, WY1, WZ0, WZ1, .17; x = LX1; c, w, h = (y0+y1)/2, y1-y0, z1-z0; zc = (z0+z1)/2
    m.add([K.quad(d,h,(x+d/2,y0,zc),(0,0,180),'plaster_white'), K.quad(d,h,(x+d/2,y1,zc),(0,0,0),'plaster_white'), K.floor_quad(x,y0,x+d,y1,z1,'plaster_white',down=True)], .7)
    m.add(K.box((d+.10,w+.10,.032), (x+d/2-.05,c,z0-.004), WHITE, .006, 2), .8); fx = x+d-.03; F = [K.box((.050,.062,h), (fx,y,zc), WHITE, .005) for y in (y0+.031,y1-.031)]+[K.box((.050,w,.062), (fx,c,z), WHITE, .005) for z in (z0+.045,z1-.031)]+[K.box((.052,.085,h), (fx,c,zc), WHITE, .006)]
    F += [K.box((.030,w/2-.1,.022), (fx,c+s*w/4,z1-.36), WHITE, .003) for s in (-1,1)]+[K.box((.012,.022,.060),(fx-.030,c-.012,zc-.05),'steel',.003), K.tube([(fx-.034,c-.012,zc-.05),(fx-.052,c-.012,zc-.05),(fx-.052,c-.012,zc-.16)],.006,'steel',8,.01)]; m.detail(F)
    v = [(fx,y1,z0),(fx,y0,z0),(fx,y0,z1),(fx,y1,z1)]; m.window(K.from_data(v, [[0,1,2,3]], 'glass_clear', [[(-p[1],p[2]) for p in v]], 'pane', smooth=False))
    m.detail([K.tube([(x-.085,y0-.42,2.30),(x-.085,y1+.42,2.30)], .011, 'brass', 10)]+[K.cyl(.019,.020,(x-.085,y,2.30),'brass',12,.005,rot=(90,0,0)) for y in (y0-.41,y1+.43)]+[K.tube([(x,y,2.30),(x-.085,y,2.30)], .007, 'brass', 8) for y in (y0-.36,y1+.36)])
    for i, (a, b) in enumerate(((-y1-.40,-y1+.04),(-y0-.04,-y0+.40))): m.detail([K.xform(o, (x-.085,0,0), (0,0,-90)) for o in drape(a, b, 0, 2.29, i+3, .115, .030, 'fabric_tan')])
    R = random.Random(8); P = [K.lathe([(0,0),(.050,0),(.066,.105),(.070,.105),(.070,.118),(.060,.118),(.056,.100),(0,.098)], 'ceramic_white', 18, (x+.045,c-.40,z0+.012), sharp=40)]            # somebody waters this
    for i in range(15):
        a, l, up = TAU*i/15*2.4+R.uniform(0,.5), R.uniform(.13,.24), R.uniform(.5,1.5); q = lambda t: (l*t*math.cos(a)*.55, l*t*math.sin(a), .10+l*up*(t-.62*t*t)); w0 = R.uniform(.016,.026); s = (-math.sin(a), math.cos(a)); V = []
        for t, k in ((0,.18),(.3,.8),(.6,1),(.85,.6),(1,.02)): p = q(t); V += [(p[0]+s[0]*w0*k*e, p[1]+s[1]*w0*k*e, p[2]+abs(e)*.006) for e in (-1,0,1)]
        F = [[3*j+i_, 3*j+i_+1, 3*j+i_+4, 3*j+i_+3] for j in range(4) for i_ in (0,1)]; P += [K.xform(K.from_data(V, F+[f[::-1] for f in F], 'leaf', sharp=180), (x+.045,c-.40,z0+.012))]
    m.detail(P)
    m.light('own', (x+d+.25,c,zc+.05), (w-.1,h-.1), 75, DAWN, (0,90,0)); m.light('own', (x+1.6,c-.2,z1+1.0), (2.4,1.6), 160, DAWN, aim(-1.7,0,-1.35))

# --------------------------------------------------------------------------------------------------------- hallway
def coat(loc, rot, mat, L=.98, seed=1, w=.215):
    """A coat on a hook: hangs from the loop in its collar, narrow at the top, folds that open towards the hem."""
    R = random.Random(seed); n = 34; ph = [R.uniform(0,TAU) for _ in range(3)]; rings = []
    for t, a, b, k in ((0,.035,.030,0),(.022,.085,.050,.02),(.055,.125,.062,.03),(.13,w*.86,.082,.05),(.24,w*.94,.092,.07),(.45,w*.90,.098,.11),(.72,w*.98,.108,.16),(1,w*1.08,.118,.20)):
        r = []
        for i in range(n): q = TAU*i/n; f = 1+k*(.62*math.sin(5*q+ph[0]+t)+.38*math.sin(9*q+ph[1]-t*1.4)); y = b*math.sin(q)*f; r.append((a*math.cos(q)*(1+(f-1)*.35)+.018*math.sin(3*t+ph[2])*t, min(y, .030+.045*(1-t)), -L*t+.006*math.sin(4*q+ph[1])*t))
        rings.append(r)
    P = [loft(rings[::-1], mat, 180, True, True)]
    for s in (-1,1):
        path = [(s*w*.70,-.030,-L*.10),(s*w*.98,-.045,-L*.24),(s*w*1.10,-.060,-L*.44),(s*w*1.06,-.085,-L*.63)]; P.append(K.sweep([(.050*math.cos(TAU*i/12)*(1+.12*math.sin(3*TAU*i/12)), .056*math.sin(TAU*i/12)) for i in range(12)], path, mat, .10, 5, sharp=180))
    P += [K.tube([(-.045,-.050,-L*.045),(0,-.066,-L*.13),(.012,-.108,-L*.34)], .010, mat, 6, .05), K.tube([(.075,-.040,-L*.045),(.050,-.070,-L*.14),(.020,-.112,-L*.34)], .010, mat, 6, .05)]+[K.cyl(.011,.004,(.030,-.112-.012*i,-L*(.40+.13*i)),'plastic_black',10,rot=(90,0,0)) for i in range(3)]
    return turn(P, loc, rot)
def picture(m, w, h, loc, rot, kind=0, frame=OAK):
    b = .022; D = [K.box((b,.022,h), (s*(w/2-b/2),-.011,0), frame, .003) for s in (-1,1)]+[K.box((w-2*b,.022,b), (0,-.011,s*(h/2-b/2)), frame, .003) for s in (-1,1)]+[]; a, c = w-.13, h-.15; m.add(turn([K.quad(w-2*b, h-2*b, (0,-.006,0), mat='paper')], loc, rot), 1.0)
    E = ([K.quad(a, c*.62, (0,-.0068,c*.19), mat='fabric_tan'), K.quad(a, c*.38, (0,-.0068,-c*.31), mat='fabric_teal'), K.cyl(.026,.0006,(a*.18,-.0068,c*.22),'paint_cream',20,rot=(90,0,0))] if kind == 0 else [K.quad(a, c, (0,-.0068,0), mat='fabric_navy'), K.quad(a*.5, c*.42, (-a*.12,-.0072,-c*.16), mat='paint_cream'), K.quad(a*.16, c*.26, (-a*.10,-.0076,-c*.24), mat='paint_red')])
    m.detail(turn(D, loc, rot)); m.add(turn(E, loc, rot), 1.0)
def hallway(m):
    y = HY1-.155; x = -2.95; Zt = .80                                       # console with a bowl, the key, the post and a small lamp
    m.add(wood((1.00,.30,.028), (x,y,Zt-.014), 'x', (), .005, 2, OAK), .9); m.detail([wood((.93,.26,.10), (x,y,Zt-.078), 'x', (Z,), .003, 1, OAK)]+[loft([[(x+sx*.445+a*q,y+sy*.110+b*q,z) for a, b in ((-1,-1),(1,-1),(1,1),(-1,1))] for z, q in ((0,.013),(Zt-.12,.019))], OAK, 40, False, False) for sx in (-1,1) for sy in (-1,1)]+[K.box((.40,.012,.076), (x+s*.215,y-.132,Zt-.078), OAK, .004) for s in (-1,1)]+[K.cyl(.011,.020,(x+s*.215,y-.138,Zt-.078),'brass',12,.004,rot=(90,0,0)) for s in (-1,1)])
    m.detail(K.lathe([(.045,0),(.050,.004),(.090,.026),(.122,.056),(.126,.057),(.123,.060),(.088,.031),(.045,.011),(0,.009)], 'ceramic_dark', 26, (x-.10,y-.01,Zt), sharp=50)); m.put('home_key', (x-.105,y-.020,Zt+.014), 25)
    m.detail([K.box((.22,.11,.0016), (x+.17,y-.03,Zt+.002+.0025*i), 'paper', 0, 1, (0,0,q)) for i, q in enumerate((8,-6,17))]); lamp(m, 'lamp_table', x-.36, y+.01, Zt, 20, .42, .86, SOFT)
    picture(m, .40, .50, (x+.10,HY1,1.52), 0, 0); picture(m, .26, .32, (x+.52,HY1,1.44), 0, 1, 'paint_dark')
    c = -3.15; m.add(wood((1.16,.022,.11), (c,HY0+.011,1.70), 'x', (NY,), .005, 1, OAK), .5); H = [c-.46,c-.23,c,c+.23,c+.46]                      # coats, shoes under them
    for h in H: m.detail([K.tube([(h,HY0+.022,1.71),(h,HY0+.070,1.700),(h,HY0+.088,1.735)], .0062, 'brass', 8, .02), K.cyl(.012,.010,(h,HY0+.084,1.733),'brass',10,.004), K.tube([(h,HY0+.022,1.675),(h,HY0+.050,1.660),(h,HY0+.058,1.682)], .0052, 'brass', 8, .012)])
    m.detail(coat((H[0]+.02,HY0+.115,1.70), 180, 'fabric_navy', 1.02, 1)); m.detail(coat((H[2]+.02,HY0+.115,1.70), 180, 'fabric_tan', .80, 4, .19))
    for dx, dy, L_, ph in ((-.018,.066,.86,0),(.030,.088,.64,1.7)):                                                                                       # a scarf, thrown over the last hook
        m.detail(loft([[(H[4]+dx+(.020+.062*min(1,t*5))*math.cos(TAU*i/16)+.010*math.sin(6*t+ph), HY0+dy+(.011+.006*math.sin(7*math.cos(TAU*i/16)+ph+2*t))*math.sin(TAU*i/16)+.007*math.sin(9*math.cos(TAU*i/16)+ph), 1.745-L_*t) for i in range(16)] for t in (1,.97,.8,.6,.4,.2,.1,.03,0)], 'fabric_red', 180)); m.detail([K.box((.006,.005,.045), (H[4]+dx+.010*math.sin(6+ph)+.013*(q-4), HY0+dy, 1.745-L_-.020), 'fabric_red') for q in range(9)])
    m.detail(K.box((1.12,.30,.012), (c+.02,HY0+.185,.006), 'rubber_grey', .004)); m.put('shoes_pair', (c-.36,HY0+.19,.012), 176); m.put('shoes_pair', (c-.05,HY0+.18,.012), 183, 0, .86)
    m.put('machine_item_4', (c+.25,HY0+.185,.012), 180, 0, 1.08); m.put('home_slipper', (c+.365,HY0+.200,.012), 171, 0, 1.08)
    m.put('suitcase_vintage', (HX0+.42,HY0+.16,0), 178); m.detail(K.box((.46,.76,.014), (HX0+.37,.35,.007), 'fabric_grey', .005))
    mx, mz = -1.92, .29; switch(m, (mx,HY1,mz), 0, True); r0, r1, o = .043, .036, .020; xt = (r0*r0-r1*r1+o*o)/(2*o); a1 = math.atan2(math.sqrt(r0*r0-xt*xt), xt); b1 = math.atan2(math.sqrt(r0*r0-xt*xt), xt-o)   # the moon by the floor
    out = [(r0*math.cos(a1+(TAU-2*a1)*i/22), r0*math.sin(a1+(TAU-2*a1)*i/22)) for i in range(23)]+[(o+r1*math.cos(b1+(TAU-2*b1)*(1-i/18)), r1*math.sin(b1+(TAU-2*b1)*(1-i/18))) for i in range(1,18)]
    moon = K.extrude(out, .013, 'em_shelf', bev=.003); K.xform(moon, (0,0,0), (90,0,0)); K.xform(moon, (mx+.004,HY1-.030,mz+.012), (0,-14,0)); m.detail([moon, K.cyl(.017,.024,(mx,HY1-.009,mz),'plastic_white',14,.004,rot=(90,0,0))]); m.light('accent', (mx,HY1-.060,mz+.01), (.07,.07), 1.5, (1,.80,.52), (-90,0,0)); m.light('accent', (mx,HY1-.050,mz+.06), (.06,.03), .5, (1,.80,.52), aim(0,.25,1))
    m.light('special', (HX0+.12,.35,1.12), (.80,1.95), 46, (1,1,1), (0,-90,0))

# ----------------------------------------------------------------------------------------------------- living room
def blanket(seed=3):
    """Pushed back in one movement: down over the backrest, across the seat and half onto the floor. In the sofa's own frame."""
    from mathutils import noise, Vector as Vc
    path = [(.400,.86),(.330,.905),(.235,.935),(.130,.905),(.060,.80),(.028,.66),(-.010,.545),(-.075,.500),(-.20,.492),(-.36,.482),(-.435,.455),(-.470,.36),(-.480,.22),(-.500,.09),(-.560,.022),(-.70,.018)]; P = [Vc((0,a,b)) for a, b in path]; P = K.fillet(P, .05, 3); L = [0]
    for a, b in zip(P, P[1:]): L.append(L[-1]+(b-a).length)
    nu, nv = 30, 46; V = []; UV = []
    for j in range(nv):
        s = L[-1]*j/(nv-1); k = max(0, min(len(P)-2, next((i for i in range(1,len(L)) if L[i] >= s), len(L)-1)-1)); f = (s-L[k])/max(1e-6, L[k+1]-L[k]); p = P[k].lerp(P[k+1], f); d = (P[k+1]-P[k]).normalized(); N = Vc((0,-d.z,d.y)); N = -N if N.dot(Vc((0,-.6,.8))) < 0 else N; t = j/(nv-1); wide = .74-.20*math.sin(math.pi*min(1,t*1.15))+.10*t; mid = .42-.16*t+.05*math.sin(5*t)
        for i in range(nu):
            u = i/(nu-1)-.5; x = mid+u*wide+.018*noise.noise(Vc((u*4,t*5,seed))); w = .030*abs(noise.noise(Vc((x*9,t*3.2,seed+2.2))))+.020*(.5+.5*math.sin(u*17+3.2*math.sin(t*4)+t*3))*(.35+.65*math.sin(math.pi*min(1,t*1.2)))+.008
            q = Vc((x,0,0))+p+N*w; V.append((q.x, q.y, max(q.z,.010+.4*w))); UV.append((u*.9,s))
    F = [[j*nu+i, j*nu+i+1, (j+1)*nu+i+1, (j+1)*nu+i] for j in range(nv-1) for i in range(nu-1)]; o = K.from_data(V, F, 'fabric_teal', [[UV[i] for i in f] for f in F], 'blanket', sharp=180)
    if sum(p.normal.z*p.area for p in o.data.polygons) < 0: o.data.flip_normals()
    return K.solidify(o, .007, 0)
def sofa(m, loc, rot):
    c = 'fabric_tan'; S = lambda o: K.shade(o, 60); P = [S(slab((1.90,.80,.17), (0,.0,.215), c, (NZ,), .02, 2)), S(slab((1.80,.20,.60), (0,.335,.52), c, (NZ,), .06, 3))]
    P += [S(slab((.175,.88,.50), (s*.965,-.0,.37), c, (NZ,), .060, 3)) for s in (-1,1)]+[S(K.box((.872,.665,.175), (s*.4385,-.085,.382+.006*(s < 0)), c, .050, 3, (0,.8*s,0))) for s in (-1,1)]
    P += [S(K.box((.86,.175,.46), (s*.436,.175,.665), c, .070, 3, (-13,0,1.2*s))) for s in (-1,1)]+[K.cyl(.017,.13,(sx*.93,sy*.36,0),'wood_walnut',10,r2=.024) for sx in (-1,1) for sy in (-1,1)]
    for o in P[4:8]: K.bend_noise(o, .010, 5, 2)
    a = S(K.box((.44,.15,.42), (0,0,0), 'fabric_red', .070, 3)); K.bend_noise(a, .02, 5, 5); P.append(K.xform(a, (-.60,-.06,.655), (-24,14,-16)))
    m.detail(turn(P+[blanket()], loc, rot)); m.block(loc[0]-.46, loc[1]-1.06, loc[0]+.46, loc[1]+1.06)
def books(R, x0, x1, y, z, h, lean=True):
    out = []; x = x0; cols = ['fabric_red','fabric_navy','plastic_green','paper','fabric_tan','leather_brown','fabric_teal','paint_cream','paper','leather_tan','paint_grey','paint_cream','plastic_orange']
    while x < x1-.02:
        t, hh, d = R.uniform(.014,.042), h*R.uniform(.66,.95), R.uniform(.13,.19); out.append(K.box((t,d,hh), (x+t/2,y+.02-d/2+.10,z+hh/2), R.choice(cols), .0025, 1, (0,R.choice((0,0,0,0,0,-3)) if lean else 0,0))); x += t+.0015
        if R.random() < .05: x += .10
    return out
def living(m):
    m.add(K.box((2.05,2.75,.012), (3.36,1.52,.006), 'carpet_lounge', .003), .9); m.detail([K.box((.05,2.75,.013), (3.36+s*1.0,1.52,.0068), 'fabric_red', .003) for s in (-1,1)])
    sofa(m, (4.70,1.60,0), -90); lamp(m, 'lamp_floor', 4.72, 2.93, 0, -90, 1.7, 1.0, WARM)
    t = (3.52,1.52); m.add(K.box((.52,1.08,.032), (*t,.375), OAK, .010, 3), 1.0); m.detail([K.cyl(.013,.365,(t[0]+sx*.20,t[1]+sy*.45,0),OAK,10,r2=.019) for sx in (-1,1) for sy in (-1,1)]+[K.box((.42,.94,.018), (*t,.17), OAK, .004)]); Zt = .391
    m.put('book_open', (t[0]-.02,t[1]+.10,Zt), -76); m.put('glasses', (t[0]+.12,t[1]-.18,Zt), -60); m.put('magazine', (t[0]-.05,t[1]-.36,Zt), -100); m.put('newspaper', (t[0],t[1]+.10,.179), -84); R = random.Random(4); m.detail([K.box((.17,.24,q), (t[0]+.02,t[1]+.38,z+q/2), c, .003, 1, (0,0,r)) for z, q, c, r in ((Zt,.030,'fabric_navy',4),(Zt+.030,.022,'leather_tan',-7),(Zt+.052,.034,'fabric_teal',11))])
    x0, x1, d, h = .35, 1.95, .26, 1.96; y = LY1-d/2; S = [.09,.47,.82,1.16,1.49,1.80]                                                                     # shelves full of books
    m.add([wood((.026,d,h), (x,y,h/2), 'z', (NZ,), .003, 1, OAK) for x in (x0+.013,x1-.013,(x0+x1)/2)]+[wood((x1-x0-.05,d-.012,.024), ((x0+x1)/2,y,z), 'x', (), .002, 1, OAK) for z in S]+[wood((x1-x0,d,.026), ((x0+x1)/2,y,h-.013), 'x', (), .003, 1, OAK), K.quad(x1-x0-.04,h-.08,((x0+x1)/2,LY1-.004,h/2),mat=OAK)], .6); B = []; mid = (x0+x1)/2
    for i, z in enumerate(S[:-1]):
        for a, b in ((x0+.03,mid-.02),(mid+.02,x1-.03)): e = R.uniform(.55,1.0); B += books(R, a, a+(b-a)*e, y-.03, z+.012, .30)
    B += [K.lathe([(0,0),(.05,0),(.075,.06),(.060,.14),(.026,.19),(.032,.215),(.027,.215),(.020,.19),(0,.10)], 'ceramic_dark', 18, (x0+.33,y,h), sharp=40), K.box((.15,.018,.20), (x1-.30,y+.02,h+.10), 'wood_walnut', .003, 1, (-9,0,8)), K.box((.115,.018,.165), (x1-.302,y+.015,h+.10), 'paper', .001, 1, (-9,0,8))]; m.detail(B)
    m.put('planter_palm', (-.42,2.66,0), 40, 0, .60); picture(m, .60, .46, (2.72,LY1,1.62), 0, 1)
    ry0, ry1 = -1.22, -.14; n = 15; w = (ry1-ry0)/n; X0 = LX1-.075; m.detail([K.shade(K.box((.075,w*.80,.56), (X0,ry0+w*(i+.5),.42), WHITE, .016, 2), 60) for i in range(n)]+[K.tube([(X0,ry0-.02,z),(X0,ry1+.02,z)], .014, WHITE, 10) for z in (.20,.64)]+[K.tube([(X0,ry1+.02,.20),(X0,ry1+.07,.20),(X0,ry1+.07,0)], .009, WHITE, 8, .02), K.cyl(.020,.055,(X0,ry1+.030,.64),'plastic_white',14,.006,rot=(-90,0,0))])            # radiator under the clock
    ck = (LX1,.12,1.83); CK = 1.28; D = [K.lathe([(0,0),(.150,0),(.152,.006),(.150,.030),(.144,.036),(.139,.030),(.138,.012),(0,.012)], 'plastic_white', 44, rot=(90,0,0), sharp=40), K.cyl(.137,.0010,(0,-.0125,0),'paper',44,rot=(90,0,0))]
    for i in range(60): a = TAU*i/60; big = i%5 == 0; r = .118 if big else .125; D.append(K.xform(K.quad(.0056 if i%15 == 0 else .0036 if big else .0012, .022 if big else .007, (0,-.0142,r), mat='void_black'), rot=(0,math.degrees(a),0)))
    m.detail(turn([K.xform(o, scale=(CK,1,CK)) for o in D], ck, -90)); m.anchor('clock', (LX1-.0155,ck[1],ck[2]), -90, k=CK)
    m.detail([K.lathe([(.20,0),(.20,.012),(.045,.035),(.030,.10),(.030,.71)], OAK, 18, (.90,-1.15,0), sharp=50)]); m.add(K.cyl(.45,.030,(.90,-1.15,.71),OAK,40,.008), .9); m.detail(dining_chair((.24,-1.12,0), 97)); m.detail(dining_chair((.98,-1.76,0), 186)); m.block(.66,-1.40,1.14,-.90)
    m.detail([K.lathe([(0,0),(.055,0),(.11,.035),(.145,.075),(.141,.077),(.105,.040),(.05,.010),(0,.008)], 'wood_walnut', 24, (.92,-1.10,.74), sharp=50)]+[K.xform(K.lathe([(0,.004),(.022,.0),(.036,.020),(.038,.038),(.030,.062),(.010,.068),(0,.060)], c, 12, sharp=80), (.92+a,-1.10+b,.754+e), (r,8,0)) for a, b, e, c, r in ((-.045,.02,0,'paint_red',10),(.045,.03,0,'plastic_green',-8),(.00,-.045,.002,'plastic_orange',4),(.005,.012,.045,'paint_red',24))])

# --------------------------------------------------------------------------------------------------------- kitchen
def kitchen(m):
    x0, x1, yf, yb, zt = -.36, 2.92, LY0+.60, LY0, .90; L = x1-x0; c = (x0+x1)/2; F = 'paint_cream'; HXc = 1.78
    m.add([slab((L,.52,.10), (c,yb+.26,.05), 'void_black', (NZ,Z,NY)), slab((L,.575,.76), (c,yb+.2875,.48), F, (NZ,NY))], .5); m.add(wood((L+.02,.635,.038), (c,yb+.3175,zt-.019), 'x', (NY,), .006, 2, OAK), 1.0); m.add(K.quad(L+.0,.56,(c,yb+.004,zt+.28),(0,0,180),'ceramic_white'), .8)
    n = 6; w = L/n; D = []
    for i in range(n):
        x = x0+w*(i+.5); parts = ((.33,.44),(.695,.17)) if i in (0,3) else ((.475,.735),) if i != 4 else ((.42,.56),(.755,.10))
        for z, h in parts: D += [K.box((w-.006,.020,h), (x,yb+.585,z), 'paint_dark' if i == 4 and h > .5 else F, .004, 2), K.tube([(x-.06,yb+.595,z+h/2-.045),(x-.06,yb+.622,z+h/2-.045),(x+.06,yb+.622,z+h/2-.045),(x+.06,yb+.595,z+h/2-.045)], .0052, 'brass', 8, .010)]
    D += [K.cyl(.019,.018,(x0+w*4.5+(j-1.5)*.10,yb+.595,.755),'plastic_black',14,.004,rot=(-90,0,0)) for j in range(4)]
    m.add(K.box((.56,.48,.010), (HXc-.03+.0,yb+.30,zt+.004), 'screen_black', .004), .6); D += [K.lathe([(r,0),(r+.0018,.0004),(r+.0036,0)], 'plastic_grey', 24, (HXc-.03+a,yb+.30+b,zt+.0092)) for a, b, r in ((-.14,-.11,.07),(.14,-.11,.085),(-.14,.11,.085),(.14,.11,.07))]           # hob, hood and its light
    m.add([K.box((.60,.46,.055), (HXc-.03,yb+.235,1.60), 'steel', .006), slab((.24,.26,.90), (HXc-.03,yb+.13,2.07), 'steel', (NY,Z), .004)], .6); D += [K.floor_quad(HXc-.03+a-.055,yb+.20,HXc-.03+a+.055,yb+.27,1.5715,'em_warm',down=True) for a in (-.15,.15)]
    for a in (-.15,.15): m.light('accent', (HXc-.03+a,yb+.235,1.565), (.10,.07), 17, WARM, (0,0,0), 160)
    s = .55; D += [K.box((.50,.40,.006), (s,yb+.31,zt+.001), 'steel', .003), K.floor_quad(s-.21,yb+.15,s+.21,yb+.47,zt+.0046,'steel_dark'), K.cyl(.024,.03,(s,yb+.085,zt),'chrome',16,.004), K.tube([(s,yb+.085,zt+.02),(s,yb+.085,zt+.29),(s,yb+.245,zt+.29),(s,yb+.255,zt+.20)], .011, 'chrome', 10, .07), K.tube([(s+.02,yb+.085,zt+.06),(s+.085,yb+.10,zt+.085)], .006, 'chrome', 8)]
    m.add([slab((1.42,.32,.62), (x0+.71,yb+.16,1.82), F, (NY,), .004)], .6); D += [K.box((.467,.018,.612), (x0+.71+(i-1)*.473,yb+.329,1.82), F, .004, 2) for i in range(3)]+[K.cyl(.011,.018,(x0+.71+(i-1)*.473+.19*(1 if i == 0 else -1),yb+.338,1.56),'brass',12,.004,rot=(-90,0,0)) for i in range(3)]
    sx0, sx1 = 2.22, 2.90; D += [wood((sx1-sx0,.20,.024), ((sx0+sx1)/2,yb+.10,z), 'x', (NY,), .003, 1, OAK) for z in (1.50,1.84)]; R = random.Random(6)
    D += [K.lathe([(0,.0),(.050,0),(.112,.016),(.114,.019),(.050,.006),(0,.005)], 'ceramic_white', 22, (sx0+.15,yb+.11,1.512+.0075*i), sharp=50) for i in range(6)]
    for i, (q, h, c_) in enumerate(((.33,.15,'paper'),(.44,.12,'leather_brown'),(.55,.17,'cardboard'))): D += [K.cyl(.043,h,(sx0+q,yb+.10,1.512),c_,16,.004), K.cyl(.045,.020,(sx0+q,yb+.10,1.512+h),OAK,16,.004)]
    D += [K.lathe([(0,0),(.026,0),(.040,.05),(.037,.095),(.034,.095),(.036,.05),(0,.008)], k_, 16, (sx0+.12+.105*i,yb+.10,1.852), sharp=50) for i, k_ in enumerate(('ceramic_white','ceramic_dark','ceramic_white','paint_blue','ceramic_white'))]
    D += [K.lathe([(0,0),(.086,0),(.092,.012),(.088,.10),(.060,.150),(.030,.160),(.012,.168),(.014,.186),(0,.190)], 'chrome', 26, (HXc-.17,yb+.19,zt+.010), sharp=40), K.tube([(HXc-.24,yb+.19,zt+.150),(HXc-.25,yb+.19,zt+.250),(HXc-.09,yb+.19,zt+.250),(HXc-.10,yb+.19,zt+.150)], .008, 'plastic_black', 8, .04), K.tube([(HXc-.10,yb+.19,zt+.08),(HXc-.05,yb+.19,zt+.13),(HXc-.035,yb+.19,zt+.155)], .012, 'chrome', 10, .02)]
    D += [K.box((.30,.20,.018), (1.12,yb+.33,zt+.009), 'wood_walnut', .006, 2, (0,0,-6)), K.cyl(.042,.13,(1.36,yb+.13,zt),'ceramic_dark',16,.005)]+[K.tube([(1.36+.012*i-.024,yb+.13,zt+.05),(1.36+.030*i-.055,yb+.13+.01*i,zt+.25+.02*(i%2))], .006, OAK, 6) for i in range(5)]+[K.shade(K.box((.30,.012,.40), (HXc-.03,yb+.632,.60), 'fabric_teal', .005, 2), 60)]
    m.detail(D); mx = HXc+.42; m.put('machine_item_0', (mx,yb+.33,zt), 205, 0, 1.0); m.put('machine_item_2', (mx+.13,yb+.155,zt), 172, 0, 1.25); m.anchor('mug', (mx,yb+.33,zt+.09))
    fx, fw, fd, fh = -.73, .64, .66, 1.86; m.add([slab((fw,fd-.06,fh), (fx,yb+(fd-.06)/2,fh/2), 'laminate_white', (NZ,NY), .012, 2)], .7); E = [K.box((fw,.058,h), (fx,yb+fd-.03,z), 'laminate_white', .016, 3) for z, h in ((.42,.72),(1.325,1.06))]                                       # refrigerator
    E += [K.tube([(fx+.26,yb+fd-.002,z0),(fx+.26,yb+fd+.040,z0+.015),(fx+.26,yb+fd+.040,z1-.015),(fx+.26,yb+fd-.002,z1)], .010, 'steel', 8, .015) for z0, z1 in ((.48,.74),(.86,1.28))]+[K.box((w_,.0012,h_), (fx+a,yb+fd+.0008,z), c_, 0, 1, (0,q,0)) for a, z, w_, h_, c_, q in ((-.12,1.50,.15,.21,'paper',3),(.06,1.62,.09,.09,'paint_yellow',-6),(-.06,1.20,.10,.15,'paint_cream',-2))]+[K.cyl(.013,.006,(fx+a,yb+fd,z),c_,12,.002,rot=(-90,0,0)) for a, z, c_ in ((-.12,1.59,'plastic_red'),(.06,1.655,'plastic_blue'),(-.06,1.265,'plastic_green'))]
    m.detail(E)

def build():
    m = Module('home', lm=1024, half=(5.4,3.5), height=HT); m.extra.update(closed=True, env_pos=[1.6,1.4,-.3], walk_seed=(.4,.35), probe_grid=dict(nx=17,nz=11,ys=[.08,.45,.9,1.4,1.95,2.4]), glass=dict(rain=0,tint=.93,mirror=.8))
    shell(m); window(m); hallway(m); living(m); kitchen(m)
    m.anchor('arrive', (HX0+.90,.35,0), 90); m.anchor('rest', (.20,.15,1.15), 90, look=[5.2,1.27,-.02], fov=46); m.anchor('lamp', (4.72,2.93,1.45)); m.anchor('door', (HX0,.35,0), 90)
    m.anchor('window', (LX1+.17,(WY0+WY1)/2,(WZ0+WZ1)/2), -90, w=WY1-WY0, h=WZ1-WZ0); m.extra['views'] = [((-4.3,.35,1.62),(5,.35,1.3),22),((.2,.15,1.15),(5.2,.02,1.27),24)]; return m
