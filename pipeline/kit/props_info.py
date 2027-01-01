"""Maps to take along: the yellow stand they are kept in, one that somebody left, and a handful fanned out on a desk.

The print on the maps is geometry, not artwork: bands, bars and lines in flat materials stay sharp at any distance and leave the
shared label atlas alone. STRIPS, TITLE and PLAN describe it once, in metres from the lower left corner of a folded map.

The check-in machines that stand beside them are older than this file: kiosk_checkin in props_equipment.py.
Add these three to the pack without building everything else again:   cd pipeline && blpy -m kit.props_info
"""
import math, random
from . import core as K
from mathutils import Vector
from .registry import prop
from .props_small import label, patch, plate, puck
from .props_equipment import bolt, bx, done, loft

W, H = .110, .210                                               # a folded map
BAND, BAR = .146, .137                                          # yellow above, a black rule, paper below
STRIPS = [('paper', 0, 0, W, BAR), ('void_black', 0, BAR, W, BAND), ('paint_yellow', 0, BAND, W, H)]                         # (material, x0, y0, x1, y1)
# two lines of title; then two piers and the bridges between them, a red dot where the Machine is, and the small print
TITLE = [('void_black', .010, .178, .084, .189), ('void_black', .010, .163, .058, .1695)]
PLAN = ([('laminate_grey', .010, y, .100, y+.0075) for y in (.0505, .0985)]
        +[('laminate_grey', x-.0022, .058, x+.0022, .0985) for x in (.014, .055, .096)]
        +[('laminate_grey', x-.0014, y, x+.0014, y+.0065) for x in (.027, .041, .069, .083) for y in (.0440, .1060)]
        +[('paint_red', .0505, .0975, .0595, .1070), ('void_black', .010, .0150, .052, .0178), ('void_black', .010, .0095, .038, .0117)])

def _ink(items, at, bends=(1, 1), lift=.0004):
    """Lay printed rectangles on a surface at(x, y, h) -> point, h metres above the paper; `bends` is how many pieces a whole map would
    need to follow its curves across and along."""
    out = []
    for mat, x0, y0, x1, y1 in items:
        n, m = max(1, round(bends[0]*(x1-x0)/W)), max(1, round(bends[1]*(y1-y0)/H)); out.append(patch(n, m, lambda u, v: at(x0+(x1-x0)*u, y0+(y1-y0)*v, lift), mat, sharp=80))
    return out

def _cover(at, bends=(1, 1), plan=True, strips=STRIPS):
    """Front of a map: three strips side by side rather than on top of each other, so that nothing flickers from afar, then the ink.
    plan: without it, only the title and the small print."""
    return _ink(strips, at, bends, 0)+_ink(TITLE+(PLAN if plan else PLAN[-2:]), at, bends)

def _standing(t, plan=True, back=True, curl=0.0):
    """One folded map standing upright: a block of paper t thick, cover towards -Y, lower left corner of the cover at the origin.
    curl: how far its top has bent over towards the reader. It bends where nothing is printed, so that the ink stays on the paper."""
    Y = [0, .035, BAR, BAND, H] if curl else [0, H]; D = [curl*(y/H)**2.2 for y in Y]
    def at(x, y, h):
        k = next(i for i in range(1, len(Y)) if y <= Y[i]+1e-9); f = (y-Y[k-1])/(Y[k]-Y[k-1]); return (x, -h-D[k-1]-(D[k]-D[k-1])*f, y)
    rim = lambda x, v, q: at(x, Y[int(v)], -t*q); V = list(range(len(Y))); strip = lambda us, vs, fn, flip=False: patch(us, vs, fn, 'paper', flip=flip, sharp=60)
    out = [strip([0, 1], V, lambda u, v: rim(0, v, 1-u)), strip([0, 1], V, lambda u, v: rim(W, v, u)), strip(1, [0, 1], lambda u, v: rim(W*u, V[-1], v))]
    if back: out.append(strip(1, V, lambda u, v: rim(W*u, v, 1), True))
    if curl: out.append(strip(1, [0, 1], lambda u, v: rim(W*u, 0, v), True))                            # its lower edge can be seen as well
    return K.join(out+_cover(at, plan=plan, strips=[('paper', 0, 0, W, Y[1]), ('paper', 0, Y[1], W, BAR)]+STRIPS[1:] if curl else STRIPS))

# ================================================================== the stand
YF, ZB, LEAN = -.012, 1.236, 14.0                               # front of the sheet, height of the fold, how far the header leans back
PANEL, PLATE, MID = (.300, .200), .012, .111                    # the lettering, the thickness of what it is on, and how far above the fold its middle is
def _up(s, out=0.0):
    """Point of the sheet s metres above the fold (below it: negative), `out` metres in front of it, as (y, z)."""
    a = math.radians(LEAN) if s > 0 else 0; return (YF+s*math.sin(a)-out*math.cos(a), ZB+s*math.cos(a)+out*math.sin(a))

def _half(z): return .134+.031*min(1, max(0, z/.86))            # the sheet widens up to where the maps begin

def _section(s, grow=0.0):
    """Cross-section of the sheet s metres above the fold: front, and two flanges turned back along its sides. grow: that much larger all round."""
    t, d, r = .0025, .040, .006; y, z = _up(s); a = math.radians(LEAN*min(1, max(0, (s+.006)/.012))); w = _half(z)+grow; n = Vector((0, math.cos(a), -math.sin(a)))      # n points away from the reader
    return [Vector((x, y, z))+n*(q-grow if q < t else q) for x, q in ((-w, d), (-w, r), (-w+r*.3, r*.3), (-w+r, 0), (w-r, 0), (w-r*.3, r*.3), (w, r), (w, d), (w-t, d), (w-t, r+t*.5), (w-r-t*.5, t), (-w+r+t*.5, t), (-w+t, r+t*.5), (-w+t, d))]
def _sheet():
    """One piece of steel with a fold near the top for the header, and the black shoe it stands in, where everybody's feet are."""
    return [loft([_section(s) for s in (-ZB+.014, -ZB+.30, -ZB+.44, -.376, -.006, .006, .222)], 'paint_yellow', 30, cap0=False), loft([_section(z-ZB, g) for z, g in ((.0175, .0016), (.0770, .0016), (.0782, .0003))], 'laminate_dark', 40, cap0=False, cap1=False)]

def _scuff():
    """The corner that faces the traffic, at the height of a trolley's bumper: paint gone down to the primer, and a few single hits. Not to
    the steel: that mirrors the dark hall, and the plate looks bitten off."""
    R = random.Random(8); out = []
    def worn(z0, z1, wide, n):
        """Ragged patch that runs around the folded edge: some of it on the front, the edge itself, some on the flange."""
        Z = [z0+(z1-z0)*i/n for i in range(n+1)]; E = [[(_half(z)-.0050, YF-.0004, z), (_half(z)-.0013, YF+.0013, z), (_half(z)+.0004, YF+.0050, z)] for z in Z]; G = [[], []]
        for i, z in enumerate(Z):
            for f in (0, 1): k = .0006+wide*(1, .6)[f]*math.sin(math.pi*i/n)**.5*R.uniform(.25, 1); zz = z+R.uniform(-.35, .35)*(z1-z0)/n*(0 < i < n); G[f].append((_half(z)-.0050-k, YF-.0004, zz) if f == 0 else (_half(z)+.0004, YF+.0050+k, zz))
        V = [p for i in range(n+1) for p in (G[0][i], *E[i], G[1][i])]; F = [[5*i+k, 5*i+k+1, 5*i+k+6, 5*i+k+5] for i in range(n) for k in range(4)]; out.append(K.from_data(V, F, 'laminate_grey', None, 'scuff', sharp=60))
    worn(.268, .386, .017, 10); worn(.424, .452, .006, 3); worn(.214, .226, .004, 2)
    for x, z, l, a in ((.094, .331, .046, 8), (.079, .313, .026, 3), (.103, .292, .017, 13), (.098, .352, .012, -4)): out.append(K.quad(l, .0013, (x, YF-.0004, z), (0, a, 0), 'laminate_grey'))
    return out

def _pocket():
    """Acrylic pocket. The engine has no see-through furniture, so what is clear about it is left out and only its edges are built:
    that is also all one sees of a clean one. Returns the parts and the height of its floor."""
    w, z0, h, y0, a = .131, .925, .098, YF-.0025, math.radians(9); yb = y0-.050; e = 'glass_clear'; out = [plate(K.rrect(.276, .318, .008, 2), .0022, 'laminate_dark', (0, YF+.0002, 1.064), (90, 0, 0), .0008)]
    out.append(K.box((2*w, .052, .004), (0, (y0+yb)/2, z0-.002), e)); top = (yb-h*math.tan(a), z0+h)
    out.append(K.xform(K.box((2*w+.006, .0045, .0045), mat='laminate_white', bev=.0012), (0, top[0], top[1]), (math.degrees(a), 0, 0)))                     # a sawn and polished edge is the one bright thing about acrylic
    for s in (-1, 1):
        x = s*w; P = [(x, yb, z0-.004), (x, top[0], top[1]), (x, y0-.030, z0+.072), (x, y0, z0+.084)]
        for p, q in zip(P, P[1:]): p, q = Vector(p), Vector(q); out.append(K.tube([p, q], .0021, 'laminate_white', 4, caps=False))
    return out, z0

def _maps(z0):
    """Two stacks. The left one is tidy except for a map that somebody has begun to pull out; of the right one a few lean over."""
    R = random.Random(11); out = []; back, t = YF-.0032, .0052  # where the hindmost ones lean, and how thick a folded map is
    def stand(x, y, tilt, turn, up=0., t=t, plan=False, right=False, **k):
        """Lower left corner at x. tilt: leans towards the reader; turn: degrees clockwise about that corner, or about the right one."""
        q = W if right else 0; o = K.xform(_standing(t, plan, **k), (-q, 0, 0)); K.xform(o, rot=(0, turn, 0)); K.xform(o, rot=(tilt, 0, 0)); out.append(K.xform(o, (x+q, y, z0+.0008+up)))
    for x, n, lean in ((-.1235, 8, 6.0), (.0115, 5, 4.0)):
        for i in range(n): stand(x+R.uniform(-.0015, .0015), back-t*(i+1), .6+lean*(i/n)**1.4, R.uniform(-.7, .7), R.choice((0, 0, .002, .004)), back=False)
    stand(-.1190, back-t*8-.0100, 8.5, -12.0, .083, .0066, True, curl=.016)
    for i, (tilt, turn) in enumerate(((5.4, 4.0), (7.2, 9.0), (9.4, 14.5))): stand(.0135, back-t*5-.0060*(i+1), tilt, turn, 0, .0056, True, True, back=i == 2)
    return out

@prop('map_stand', lod=.42, ao=.40)
def map_stand():
    """Yellow map stand, .42 x .34, 1.45 high: a folded sheet on a heavy foot, an acrylic pocket full of maps, one of them pulled half out.
    Header for the engine's lettering: .300 x .200, centre (0,-.0033,1.3466), leaning back 14 degrees. FACES in src/world/extras.js repeats
    that, and test/unit/extras.test.mjs compares the two."""
    P = [puck((.42, .34, .030, 3), [(0, 0), (0, .010), (.0025, .0125)], 'steel', caps=(0, 1), sharp=30), bx((.300, .120, .005), (0, YF+.022, .0125), 'steel_dark', .0015, 'b')]
    P += [bolt((sx*.128, YF+.022+sy*.046, .0175), .0085, 'steel', h=.55, seg=6) for sx in (-1, 1) for sy in (-1, 1)]
    pocket, floor = _pocket(); P += _sheet()+_scuff()+pocket+_maps(floor)
    o = plate(K.rrect(PANEL[0]+.018, PANEL[1]+.014, .006, 2), PLATE-.0004, 'laminate_dark', (0, 0, 0), (90, 0, 0), .0015)                                     # its front ends PLATE in front of the sheet
    y, z = _up(MID, .0004); P += [K.xform(o, (0, y, z), (-LEAN, 0, 0)), label('asset', .060, .0235, (.085, YF+.0029, 1.13), (0, 0, 180))]                                                    # and a number on its back, for the people who count such things
    return done(P)

# ================================================================== loose maps
@prop('map_folded', lod=.4, ao=.10, solid=False)
def map_folded():
    """Terminal map, .11 x .21, left lying face up; it has been unfolded once too often and does not quite close any more."""
    # One sheet folded to and fro: seven leaves, each lying higher than the one below at both ends, joined right and left in turn. The last is the cover.
    L = (.0008, .0030, .0036, .0064, .0070, .0098, .0104); R = (.0010, .0016, .0058, .0064, .0108, .0114, .0205); out = []; w = W/2
    leaf = lambda k: lambda u: (-w+W*u+(.0007*math.sin(5*k) if 0 < k < 6 else 0), L[k]+(R[k]-L[k])*u**1.2+.00018*k*math.sin(math.pi*u))
    for k in range(6):
        f = leaf(k); e = (H-.0022)/2; out += [patch(3, 1, lambda u, v: (f(u)[0], (2*v-1)*e, f(u)[1]), 'paper', flip=down, sharp=80) for down in (False, True)]
        u = 1 if k % 2 == 0 else 0; p, q = f(u), leaf(k+1)(u); out.append(patch(1, [0, 1], lambda a, v: ((p[0] if v < .5 else q[0]), (2*a-1)*e, p[1] if v < .5 else q[1]), 'paper', flip=u == 0, sharp=80))
    f = leaf(6)
    def at(x, y, h):
        u = max(0, min(1, x/W)); d = (Vector(f(min(1, u+.01)))-Vector(f(max(0, u-.01)))).normalized(); p = f(u); return (p[0]-d.y*h, y-H/2, p[1]+d.x*h+.0008*u*(y/H-.5))
    out.append(patch(4, 1, lambda u, v: at(W*u, H*v, -.0003), 'paper', flip=True, sharp=80)); return K.join(out+_cover(at, (4, 1)))

@prop('map_fan', lod=.4, ao=.12, solid=False)
def map_fan():
    """Six maps fanned out on a desk for whoever asks, .42 wide; the last one has been looked at and put back."""
    out = []; n = 6; t = .0058
    for i, off in enumerate((1.5, -1, .5, 2, -1.5, -5)):
        top = i == n-1; rest = .0045*(i > 0); curl = .0217*(1 if top else .45)                          # each rests on the edge of the one before it, and the top one has begun to curl
        def at(x, y, h): return (x-W/2, y+.045, t+h+rest*x/W+curl*max(0, y/H-.45)**2)
        P = [at(x, y, 0) for x, y in ((0, 0), (W, 0), (W, H*.5), (W, H), (0, H), (0, H*.5))]; m = len(P)
        rim = K.from_data(P+[(x, y, max(0, z-t)) for x, y, z in P], [[m+k, m+(k+1) % m, (k+1) % m, k] for k in range(m)], 'paper', None, 'rim', smooth=False)
        out.append(K.xform(K.join([rim, *_cover(at, (1, 6 if top else 3), top)]), (0, -.155, .0006+t*.62*i), (0, 0, 34-15.5*i+off)))
    return K.xform(K.join(out), (0, .02, 0))

# ==================================================================
if __name__ == '__main__':
    # These three are younger than the rest of the pack. Everything that is in it already is written back as it was read, number by number.
    import os, sys
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); import export_props as X, tpak
    from . import props_info as me, registry as REG                                                    # this module under its real name: that is where the registry has its functions from
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(X.ROOT, 'assets', 'props.tpk'); meta, arrays = tpak.read(path); mine = [s for s in REG.PROPS.values() if s['fn'].__module__ == me.__name__]
    for s in mine:
        for k in [k for k in arrays if k.startswith(s['name']+'.')]: del arrays[k]
        K.reset(); o = s['fn'](); A, m = X.pack(o, s); arrays.update({f"{s['name']}.{k}": v for k, v in A.items()})
        if s['lod'] < 1 and m['tri'] > 150: B, l = X.pack(K.decimate(K.copy(o), s['lod']), s); arrays.update({f"{s['name']}.l{k}": v for k, v in B.items()}); m['lod'] = l
        m['solid'] = s['solid']; meta['props'][s['name']] = m; print(f"{s['name']:12s} {m['tri']:5d} triangles, far {m.get('lod', m)['tri']:4d}, {[round(h-l, 3) for l, h in zip(m['lo'], m['hi'])]}")
    tpak.write(path, meta, arrays); print('wrote', path, os.path.getsize(path)//1024, 'KB', len(meta['props']), 'props')
