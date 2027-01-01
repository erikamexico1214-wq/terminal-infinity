"""Large equipment and furniture: security lane, baggage claim, duty-free, lounge and circulation.

Reading order: decal sheet layout, helpers, the five families of props, and last the painter of the decal sheet.
After changing `_ART` or a painter, repaint the sheet:   cd pipeline && blpy -m kit.props_equipment

Conventions on top of docs/SPEC.md
 - Whatever the engine moves, repaints or sees through is a prop of its own (belts, handrails, piano keys, screens, glass
   panes). It shares the origin of its parent, so parent and child are placed with one matrix.
 - Builders take their main dimension as a keyword (`travelator(length=12)`), so a module script can call them directly.
 - All sizes are metres. "Hidden" faces (undersides on the floor, backs against a wall) are never built.
"""
import math, random
import bmesh
from mathutils import Vector
from . import core as K, materials as MT
from .registry import prop
from .decals import duv

TAU = 2*math.pi

# ====================================================================================================================
# Decal sheet: name -> size in pixels. Positions come from a deterministic packer, so adding artwork never means
# shuffling coordinates by hand. The painters at the end of this file fill exactly these rectangles.
# ====================================================================================================================
_ART = dict(
    # security
    xray_a=(272,170), xray_b=(160,100), xray_keys=(104,44), brand_cx=(96,24), warn_xray=(28,28), estop=(24,24), plate=(44,28),
    pinch=(24,24), md_head=(104,26), divest=(128,34), form=(30,42),
    # baggage claim
    nosit=(52,26), alike=(100,32),
    # duty-free
    lb_whisky=(40,50), lb_malt=(40,44), lb_cognac=(46,34), lb_rum=(40,40), lb_vodka=(34,56), lb_gin=(38,44), lb_wine=(38,46),
    fl_a=(34,24), fl_b=(24,30), fl_c=(34,16), fl_d=(24,24), fl_e=(30,18),
    ct_noct=(34,52), ct_vane=(34,52), ct_sol=(34,48), ct_malt=(30,60), ct_rose=(34,46), ct_choc=(56,32), ct_tea=(30,38), ct_mint=(48,28),
    price_a=(150,11), price_b=(150,11), price_card=(38,24), till=(74,32), hdr_spirits=(170,22), hdr_parfum=(170,22), tester=(30,16),
    promo=(96,152), pos=(72,48), pinpad=(26,42), keys=(72,26),
    # lounge
    shade=(32,60), piano_name=(88,14), menu=(28,42), score=(88,62),
    # circulation
    kiosk=(110,176), kiosk_slots=(72,28), info_i=(44,44), back5=(60,28), hdr_info=(96,22), directory=(132,230), handrail=(72,22), hazard=(64,12),
    reader=(22,36), door_auth=(84,26), door_alarm=(64,34), push=(26,12),
)

def _skyline(items, width=512, gap=2):
    """Bottom-left skyline packing: x and y of every rectangle, y down. Tries a few orders, big things first, and keeps the first that fits."""
    for order in (lambda w, h: (-h,-w), lambda w, h: (-w*h,-h), lambda w, h: (-max(w,h),-w*h), lambda w, h: (-(w+h),-h)):
        sky = [(gap, gap, width-gap)]; out = {}                                # segments: x, height so far, length
        for name, (w, h) in sorted(items.items(), key=lambda kv: (*order(*kv[1]), kv[0])):
            best = None; W, H = w+gap, h+gap
            for i, (x, _, _) in enumerate(sky):
                if x+W > width: continue
                y = 0; left = W; j = i; waste = 0; seg = []
                while left > 0: y = max(y, sky[j][1]); seg.append((sky[j][1], min(left, sky[j][2]))); left -= sky[j][2]; j += 1
                waste = sum((y-q)*l for q, l in seg); score = (y+H+waste/W*1.5, waste, x)
                if y+H <= width and (best is None or score < best[0]): best = (score, x, y)
            if best is None: break
            _, x, y = best; out[name] = (x, y, x+w, y+h); cut = []
            for sx, sy, sl in sky:                                             # raise the skyline under the new rectangle
                if sx+sl <= x or sx >= x+W: cut.append((sx, sy, sl)); continue
                if sx < x: cut.append((sx, sy, x-sx))
                if sx+sl > x+W: cut.append((x+W, sy, sx+sl-x-W))
            sky = sorted(cut+[(x, y+H, W)])
        else: return out
    raise ValueError(f'decal sheet is full at "{name}"')

RECT = _skyline(_ART)

def art(name, part=(0,0,1,1)):
    """Atlas UVs (u0,v0,u1,v1) of a piece of artwork, or of a fraction of it (x0,y0,x1,y1 from its top left).
    Half a texel is kept back so that bilinear filtering cannot pull in the neighbour."""
    x0, y0, x1, y1 = RECT[name]; w, h = x1-x0, y1-y0; a, b, c, d = part
    return duv('equip', x0+w*a+.5, y0+h*b+.5, x0+w*c-.5, y0+h*d-.5)

# ====================================================================================================================
# Helpers
# ====================================================================================================================
_SIDE = dict(l=(-1,0,0), r=(1,0,0), f=(0,-1,0), k=(0,1,0), b=(0,0,-1), t=(0,0,1))
FACE_L, FACE_R, FACE_BACK, FACE_UP = (0,0,-90), (0,0,90), (0,0,180), (-90,0,0)  # rotations that turn a front-facing decal

def cull(o, test):
    """Delete faces for which test(centre, normal) is true."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if test(f.calc_center_median(), f.normal)], context='FACES')
    bm.to_mesh(o.data); bm.free(); o.data.update(); return o

def bx(size, loc, mat, bev=.003, hide='', seg=1, rot=(0,0,0)):
    """Box standing on `loc` (the centre of its bottom face). `hide` names faces nobody can see, which are left out together
    with their bevels: l r = -X +X, f k = front back, b t = bottom top."""
    o = K.box(size, (0,0,size[2]/2), mat)
    if hide: dirs = [Vector(_SIDE[c]) for c in hide]; cull(o, lambda c, n: any(n.dot(d) > .9 for d in dirs))
    if bev: K.bevel(o, min(bev, min(size)*.45), seg)
    K.uv_box(o); return K.xform(o, loc, rot)

def rounded(pts, r, seg=3):
    """2D polygon with rounded corners; r is one radius or a list with one per corner (0 keeps the corner)."""
    n = len(pts); out = []
    for i, p in enumerate(pts):
        ri = r[i] if isinstance(r, (list,tuple)) else r; p = Vector(p)
        if ri <= 0: out.append(tuple(p)); continue
        a, b = Vector(pts[i-1])-p, Vector(pts[(i+1)%n])-p; half = a.angle(b)/2
        d = min(ri/math.tan(half), a.length*.49, b.length*.49); a, b = p+a.normalized()*d, p+b.normalized()*d
        for k in range(seg+1): t = k/seg; out.append(tuple(a*(1-t)**2+p*2*t*(1-t)+b*t*t))
    return out

def rect(w, h, x=0, y=0): return [(x-w/2,y-h/2),(x+w/2,y-h/2),(x+w/2,y+h/2),(x-w/2,y+h/2)]

def slab(outline, depth, mat, bev=0.0, seg=1, holes=(), caps='tb', sharp=30):
    """Extrude an XY outline up by depth with smooth curved sides. caps: which ends exist (t = top, b = bottom)."""
    o = K.extrude(outline, depth, mat, holes=holes)
    if len(caps) < 2: d = -1 if 't' in caps else 1; cull(o, lambda c, n: n.z*d > .99 or (not caps and abs(n.z) > .99))
    K.shade(o, sharp)
    if bev: K.bevel(o, bev, seg)
    return K.uv_box(o)

def along_x(outline, x0, x1, mat, **kw): return K.xform(slab(outline, x1-x0, mat, **kw), (x0,0,0), (90,0,90))   # outline in (y,z)
def along_y(outline, y0, y1, mat, **kw): return K.xform(slab(outline, y1-y0, mat, **kw), (0,y1,0), (90,0,0))   # outline in (x,z); 't' cap = front

def loft(rings, mat, sharp=35, cap0=True, cap1=True, closed=True):
    """Skin through rings of equal point count (counter-clockwise seen from the end the rings travel towards).
    UVs run in metres around the widest ring and along the skin."""
    m = len(rings[0]); R = [[Vector(p) for p in r] for r in rings]; k = m if closed else m-1
    def around(r): 
        s = [0]
        for i in range(k): s.append(s[-1]+(r[(i+1)%m]-r[i]).length)
        return s
    U = max((around(r) for r in R), key=lambda s: s[-1]); L = [0]
    for a, b in zip(R, R[1:]): L.append(L[-1]+sum((q-p).length for p, q in zip(a, b))/m)
    V = [p for r in R for p in r]; F = []; T = []
    for j in range(len(R)-1):
        for i in range(k):
            a, b = i, (i+1)%m; F.append([j*m+a, j*m+b, (j+1)*m+b, (j+1)*m+a]); T.append([(U[i],L[j]),(U[i+1],L[j]),(U[i+1],L[j+1]),(U[i],L[j+1])])
    flat = lambda r: [(p.x, p.y+p.z) for p in r]
    if cap0: F.append(list(range(m))[::-1]); T.append(flat(R[0])[::-1])
    if cap1: F.append([(len(R)-1)*m+i for i in range(m)]); T.append(flat(R[-1]))
    o = K.from_data(V, F, mat, T, sharp=sharp); K.weld(o); return K.shade(o, sharp)

def upright(o):
    """Turn the texture by a quarter. Wood grain and brushing run along U, which `uv_box` puts across tall boards and `loft` across long ones."""
    for d in o.data.uv_layers.active.data: u, v = d.uv; d.uv = (v,-u)
    return o

def rring(w, d, r, z, seg=3, x=0, y=0): return [(x+a, y+b, z) for a, b in K.rrect(w, d, r, seg)]

def dec(name, w, h, loc, rot=(0,0,0), emit=False, part=(0,0,1,1)):
    """A flat piece of artwork, w x h metres, facing -Y before `rot`."""
    return K.quad(w, h, loc, rot, 'decal_emit' if emit else 'decal', art(name, part))

def wrap(name, r, z0, z1, deg, seg=5, turn=0.0, part=(0,0,1,1), mat='decal'):
    """Artwork bent around a vertical cylinder of radius r, centred on the front."""
    u0, v0, u1, v1 = art(name, part); V = []; F = []; T = []
    for i in range(seg+1):
        a = math.radians(-90+turn-deg/2+deg*i/seg); V += [(r*math.cos(a), r*math.sin(a), z0), (r*math.cos(a), r*math.sin(a), z1)]
    for i in range(seg): a, b = u0+(u1-u0)*i/seg, u0+(u1-u0)*(i+1)/seg; F.append([2*i,2*i+2,2*i+3,2*i+1]); T.append([(a,v0),(b,v0),(b,v1),(a,v1)])
    return K.from_data(V, F, mat, T, 'wrap')

def bolt(loc, r=.006, mat='steel', rot=(0,0,0), h=.4, seg=8): return K.lathe([(r,0),(r,r*h*.6),(r*.72,r*h),(0,r*h)], mat, seg, loc, rot)

def many(o, places):
    """Copies of `o` at the given (x,y,z) or (x,y,z,turn) places; `o` itself is used up."""
    out = [K.copy(o, p[:3], (0,0,p[3] if len(p) > 3 else 0)) for p in places]; K.delete(o); return out

def pane(line, z0, z1):
    """Upright glass over a floor line [(x,y), ...]: one sheet, UV.x = metres along the line, UV.y = height above the floor, which is what
    the see-through glass shader expects (its fingerprints sit at hand height)."""
    V = []; F = []; T = []; s = 0
    for i, (x, y) in enumerate(line):
        if i: s0 = s; s += math.dist(line[i-1], line[i]); k = 2*i; F.append([k-2,k,k+1,k-1]); T.append([(s0,z0),(s,z0),(s,z1),(s0,z1)])
        V += [(x,y,z0),(x,y,z1)]
    return K.from_data(V, F, 'glass_clear', T, 'pane', sharp=30)

_PLAIN = None
def done(*parts):
    """Join the parts. Surfaces whose texture is plain white (glass, chrome, laminate, emitters) get one continuous skewed
    projection instead of box UVs: nothing visible changes, but neighbouring vertices weld, which makes the download smaller."""
    flat = []
    for p in parts: flat.extend(p if isinstance(p, (list,tuple)) else [p])
    o = K.join(flat); me = o.data; global _PLAIN
    if _PLAIN is None: _PLAIN = {n for n, d in MT.TABLE.items() if d['tex'] == 'white'}
    plain = [bool(m) and MT.base(m.name) in _PLAIN for m in me.materials]; uv = me.uv_layers.active.data
    for f in me.polygons:
        if plain[f.material_index]:
            for li in f.loop_indices: x, y, z = me.vertices[me.loops[li].vertex_index].co; uv[li].uv = (x+.31*y+.17*z, z+.23*y-.11*x)
    return o

# ====================================================================================================================
# Security lane. Bags travel along +X; passengers walk along the front (-Y); the operator sits behind.
# ====================================================================================================================
BELT_Z, TUNNEL = .75, (.64, .44)                       # X-ray belt height; clear opening width and height

def curtain(width, height, n, seed, open_at=None, layers=1, gap=.05, mat='plastic_black', thick=.003, sway=1.0):
    """Overlapping rubber strips hanging from z=0 in the YZ plane, facing +X. `open_at`=(centre, half width) in metres makes the
    strips there curl aside, the way old ones stay parted, so that one can see in."""
    R = random.Random(seed); out = []; w = width/n*1.16
    for l in range(layers):
        for i in range(n):
            y = (i+.5)/n*width-width/2; side = .0025*(1 if i%2 else -1); bow = R.uniform(-.012,.016)*sway; tw = R.uniform(-.05,.05)*sway; pull = lean = 0.
            if open_at and abs(y-open_at[0]) < open_at[1]*1.6:
                k = max(0, 1-abs(y-open_at[0])/(open_at[1]*1.6)); pull = (1 if y > open_at[0] else -1)*(open_at[1]-abs(y-open_at[0])*.45)*min(1,k*2.2); lean = .05*k
            V = []; S = 5
            for j in range(S+1):
                t = j/S; x = side-l*gap+bow*t*t*2+lean*t*t; yy = y+pull*t**1.3; c, s = math.cos(tw*t+pull*2.2*t), math.sin(tw*t+pull*2.2*t)
                V.append([(x-s*w/2-thick/2*c, yy-c*w/2, -height*t*(1-abs(pull)*.35)), (x+s*w/2-thick/2*c, yy+c*w/2, -height*t*(1-abs(pull)*.35)),
                          (x+s*w/2+thick/2*c, yy+c*w/2, -height*t*(1-abs(pull)*.35)), (x-s*w/2+thick/2*c, yy-c*w/2, -height*t*(1-abs(pull)*.35))])
            out.append(loft(V, mat, sharp=50, cap0=False))
    return out

def mushroom(loc, rot=(0,0,0)):
    """Emergency stop: yellow plate, black collar, red mushroom head. Faces -Y before rotation."""
    head = K.lathe([(.013,0),(.013,.010),(.0195,.012),(.021,.018),(.0185,.0245),(.010,.0275),(0,.028)], 'plastic_red', 16, rot=(90,0,0))
    collar = K.lathe([(.0165,0),(.0165,.006),(.013,.0075)], 'plastic_black', 14, rot=(90,0,0))
    plate = bx((.066,.006,.066), (0,-.003,-.033), 'plastic_yellow', .002, 'k'); ring = dec('estop', .062, .062, (0,-.0064,0))
    return K.xform(K.join([plate, ring, K.xform(collar,(0,-.0066,0)), K.xform(head,(0,-.0066,0))]), loc, rot)

def louvre(w, h, n, loc, rot=(0,0,0), mat='paint_dark'):
    """Pressed ventilation grille: n sloping blades in front of a black recess, facing -Y."""
    V = []; F = []; p = h/n
    for i in range(n):
        z = -h/2+i*p; k = len(V); V += [(-w/2,-.009,z+p*.18),(w/2,-.009,z+p*.18),(w/2,-.001,z+p*.98),(-w/2,-.001,z+p*.98),(-w/2,-.0065,z+p*.05),(w/2,-.0065,z+p*.05)]
        F += [[k,k+1,k+2,k+3],[k+4,k+5,k+1,k]]
    return K.xform(K.join([K.from_data(V, F, mat, sharp=20), K.quad(w, h, (0,-.0005,0), mat='void_black')]), loc, rot)

def foot(loc, h=.06, r=.028, mat='steel'):
    """Levelling foot of height h."""
    return K.lathe([(r,0),(r,.008),(r*.5,.016),(.007,.02),(.007,h)], mat, 12, loc)

@prop('xray_machine', lod=.35, ao=.55)
def xray_machine():
    """Cabin-baggage scanner. Body 2.30 m, belt 3.28 m long at z .75, clear opening .64 x .44, 1.55 m to the top of the beacon."""
    w, h = TUNNEL; z = BELT_Z; P = []
    # --- base cabinet: dark core with three doors standing proud of it, so the gaps read as real gaps
    P.append(bx((2.12,.80,.58), (0,0,.085), 'paint_dark', .006, 'tb'))
    for x, dw in ((-.72,.66),(0,.76),(.72,.66)):
        for s, r in ((-1,0),(1,180)):
            P.append(K.xform(bx((dw,.016,.50), (0,-.008,0), 'paint_grey', .004, 'k'), (x,s*.40,.125), (0,0,r)))
            for lx in (-dw/2+.04, dw/2-.04): P.append(K.xform(bolt((lx,0,.455), .010, 'chrome', (90,0,0), .3, 10), (x,s*.416,.125), (0,0,r)))
    P += [louvre(.52,.20,9,(0,-.417,.27)), louvre(.44,.11,5,(-.72,-.417,.23)), louvre(.52,.20,9,(0,.417,.27),(0,0,180))]
    P += [foot((x,y,0), .09) for x in (-.98,.98) for y in (-.33,.33)]
    # --- belt bed: aluminium side rails carry everything above them and run past the body at both ends
    L = 1.64
    rail = rounded([(-.026,0),(.026,0),(.026,.098),(-.026,.098)], [.004,.004,.012,.012], 2)
    for s in (-1,1):
        P.append(K.xform(along_x(rail, -L, L, 'alu', caps=''), (0,s*(w/2+.032),.667)))
        for e in (-1,1): P.append(K.xform(slab(K.rrect(.056,.102,.014,2), .012, 'plastic_black', .002, caps='t'), (e*L,s*(w/2+.032),.716), (90,0,90*e)))
    P.append(bx((2*L-.12,w,.01), (0,0,.69), 'paint_dark', 0, 'lrfkt'))
    # rubber belt: a closed loop round two end rollers; subdivided so that the baked occlusion can darken it inside the tunnel
    r = .036; zc = z-r; N = 14; path = [(-L+.05+(2*L-.1)*i/N, z) for i in range(N+1)]
    path += [(L-.05+r*math.sin(a), zc+r*math.cos(a)) for a in (math.pi*k/6 for k in range(1,7))]+[(-L+.05-r*math.sin(a), zc-r*math.cos(a)) for a in (math.pi*k/6 for k in range(0,6))]
    P.append(loft([[(x,s*(w/2-.012),q) for x, q in path] for s in (-1,1)], 'plastic_black', 30, cap0=False, cap1=False))
    for e in (-1,1): P.append(bx((.05,w,.022), (e*(L-.115),0,.676), 'steel_dark', .003, 'b'))
    # --- hoods over the tunnel, lower than the generator tower in the middle. Each is an arch standing on the rails.
    def hood(hw, z0, z1, c, inner=0.):
        out = [(hw,z0),(hw,z1-c),(hw-c,z1),(-hw+c,z1),(-hw,z1-c),(-hw,z0)]; rad = [0,.03,.03,.03,.03,0]
        if inner: iw, iz = w/2+inner, z+h+inner; out += [(-iw,z0),(-iw,iz),(iw,iz),(iw,z0)]; rad += [0,.022,.022,0]
        return rounded(out, rad, 3)
    P.append(along_x(hood(.47,.70,1.405,.10,.01), -.55, .55, 'paint_white', bev=.007, seg=2))
    for e in (-1,1):
        P.append(cull(along_x(hood(.415,.765,1.292,.075), min(e*.545,e*1.112), max(e*.545,e*1.112), 'paint_white', caps=''), lambda c, n: n.z < -.9))
        P.append(along_x(hood(.421,.765,1.299,.077,1e-4), min(e*1.105,e*1.152), max(e*1.105,e*1.152), 'plastic_black', bev=.005, seg=2))
    # tunnel lining; the short dark band in the middle is the slot the beam comes through
    X = [-1.11,-.85,-.6,-.38,-.2,-.021]; X = X+[-x for x in X[::-1]]
    sect = [(-w/2,z-.03),(-w/2,z+h-.02),(-w/2+.02,z+h),(w/2-.02,z+h),(w/2,z+h-.02),(w/2,z-.03)]
    lin = loft([[(x,a,b) for a, b in sect] for x in X], 'steel', cap0=False, cap1=False, closed=False)
    K.set_mat(lin, 'void_black', [f.index for f in lin.data.polygons if abs(f.center.x) < .02]); P.append(lin)
    for e in (-1,1):                                                            # photocell pairs that start and stop the belt
        for s in (-1,1): P.append(K.lathe([(.011,0),(.011,.004),(.007,.005),(.007,.003),(0,.003)], 'plastic_black', 10, (e*1.03,s*w/2,z+.045), (90*s,0,0)))
    # --- lead-rubber curtains: closed at the entry, worn open at the exit
    for e, o in ((-1,None),(1,(-.07,.10))):
        c = K.join(curtain(w-.012, h-.012, 9, 5+e, o, 2, .07)); P.append(K.xform(c, (e*1.09,0,z+h-.002), (0,0,0 if e > 0 else 180)))
        P.append(bx((.10,w-.004,.014), (e*1.055,0,z+h-.014), 'steel_dark', .002, 't'))
    # --- things people touch, read and ignore
    P += [mushroom((-1.02,-.419,.93)), mushroom((1.02,-.419,.93)), mushroom((.62,.419,.93),(0,0,180))]
    P.append(dec('brand_cx', .40, .10, (0,-.4708,1.17))); P.append(bx((.94,.004,.018), (0,-.470,1.075), 'paint_blue', 0, 'kb'))
    P.append(dec('brand_cx', .32, .08, (0,.4708,1.17), FACE_BACK))
    P += [dec('warn_xray', .075, .075, (e*1.02,-.4158,1.10)) for e in (-1,1)]+[dec('pinch', .05, .05, (e*1.42,-.3785,.715)) for e in (-1,1)]
    P += [dec('plate', .088, .056, (.80,-.4168,.52)), dec('warn_xray', .06, .06, (.44,.4708,.80), FACE_BACK)]
    lid = bx((.86,.56,.012), (0,0,1.404), 'paint_white', .004, 'b'); P.append(lid)
    P += [bolt((sx*.40,sy*.25,1.416), .007) for sx in (-1,1) for sy in (-1,1)]
    # power and "X-ray on" lamps at both ends; only the green ones are lit
    for e in (-1,1):
        P.append(bx((.17,.05,.022), (e*1.0,-.27,1.291), 'plastic_black', .004, 'b'))
        for dx, m in ((-.045,'em_green'),(.045,'glass_rose')): P.append(K.lathe([(.015,0),(.0145,.006),(.010,.012),(0,.0145)], m, 12, (e*1.0+dx,-.27,1.313)))
    # beacon on the tower
    P.append(K.lathe([(.036,0),(.036,.006),(.012,.011),(.012,.062),(.034,.066),(.034,.078)], 'plastic_black', 16, (.40,.18,1.404)))
    P.append(K.lathe([(.031,0),(.032,.05),(.027,.064),(.012,.071),(0,.072)], 'em_amber', 16, (.40,.18,1.482)))
    # mains lead leaving the base at the back
    P.append(K.tube([(-.62,.40,.20),(-.62,.47,.17),(-.63,.50,.012),(-.70,.56,.010),(-1.06,.545,.010)], .008, 'plastic_black', 6, .05, 4))
    return done(P)

_MON = [((-.292,.085,1.085), (-6,0,13)), ((.292,.085,1.085), (-6,0,-13))]    # screen centres and (tilt,0,yaw) of the two monitors
_MON_ACTIVE = (.512, .320)

def monitor(w, h, depth=.042, bezel=.013, chin=.010):
    """Desk monitor around an active area w x h centred on the origin, facing -Y. The glass itself is dark."""
    W, H = w+2*bezel, h+2*bezel+chin; cz = -chin/2
    frame = along_y(rounded(rect(W,H,0,cz), .008, 2), -.006, .012, 'plastic_black', bev=.002)
    back = loft([[(x,.012,z+cz) for x, z in rounded(rect(W-.004,H-.004), .008, 2)], [(x*.92,.026,z*.90+cz) for x, z in rounded(rect(W,H), .03, 2)], [(x*.60,depth,z*.62+cz) for x, z in rounded(rect(W,H), .04, 2)]][::-1], 'plastic_black', cap0=True, cap1=False)
    return [frame, back, K.quad(w, h, (0,-.0064,0), mat='screen_black'), dec('plate', .03, .009, (0,-.0064,-h/2-bezel*.5-chin*.6), part=(.1,.1,.9,.4))]

def castor(loc, r=.025, turn=0): 
    return K.xform(K.join([K.cyl(r, .018, (-.009,0,r), 'plastic_black', 10, rot=(0,90,0)), bx((.026,.036,.02), (0,-.004,r*1.35), 'plastic_black', .003, 'b')]), loc, (0,0,turn))

def paper_cup(loc, lid=True):
    P = [K.lathe([(.0295,0),(.040,.105)], 'paper', 12), wrap('plate', .0369, .040, .078, 90, 3, part=(.05,.05,.95,.6))]
    if lid: P.append(K.lathe([(.0425,.103),(.043,.110),(.040,.113),(.039,.119),(.034,.120),(.032,.116),(0,.116)], 'plastic_white', 12))
    else: P.append(K.lathe([(.040,.105),(.0415,.107),(.0405,.109),(.039,.107),(.036,.082),(0,.082)], 'paper', 16))
    return K.xform(K.join(P), loc)

@prop('xray_monitor_desk', lod=.35, ao=.6)
def xray_monitor_desk():
    """Operator station, 1.40 x .70 desk at .74; the operator sits on the front side (-Y). Put `xray_monitor_screens` on the same
    origin for the pictures, or draw your own quads there (see its docstring for the exact rectangles)."""
    P = [slab(K.rrect(1.40,.70,.025,3), .028, 'laminate_grey', bev=.003, caps='tb')]; K.xform(P[0], (0,0,.712))
    P.append(bx((1.24,.04,.024), (0,.24,.638), 'paint_dark', 0, 'lr'))
    for s in (-1,1):                                                              # steel T-legs with a cable riser
        P += [bx((.055,.62,.03), (s*.62,0,.012), 'paint_dark', .006, 'b'), bx((.05,.07,.67), (s*.62,.06,.042), 'paint_dark', .004, 'tb'), bx((.05,.60,.025), (s*.62,0,.687), 'paint_dark', .003, 't')]
        P += [K.cyl(.018, .012, (s*.62,y,0), 'plastic_black', 10) for y in (-.27,.27)]
    P.append(bx((1.19,.012,.36), (0,.20,.30), 'perforated', .002)); 
    # computer under the desk
    P += [bx((.19,.44,.42), (-.44,.02,.10), 'paint_dark', .006, 'b'), louvre(.13,.16,8,(-.44,-.2015,.22)), bx((.22,.40,.012), (-.44,.02,.088), 'steel_dark', .002)]
    P += [K.quad(.012, .004, (-.50,-.2008,.485), mat='em_green'), K.quad(.13, .035, (-.44,-.2008,.44), mat='plastic_black')]
    # monitors on a twin arm
    P += [slab(K.rrect(.12,.10,.015,2), .012, 'alu', bev=.002, caps='t'), K.cyl(.0175, .36, (0,.25,.752), 'alu', 14, .003, caps=True)]; K.xform(P[-2], (0,.25,.740))
    P.append(K.lathe([(.026,0),(.026,.05)], 'plastic_black', 14, (0,.25,1.055)))
    for (c, r) in _MON:
        s = 1 if c[0] > 0 else -1; m = K.join(monitor(*_MON_ACTIVE)); P.append(K.xform(m, c, r))
        P.append(K.tube([(s*.02,.25,1.08),(s*.17,.262,1.08),(s*.29,.155,1.085)], .013, 'alu', 6, .05, 2)); P.append(K.xform(bx((.10,.014,.10), (0,.045,-.05), 'plastic_black', .003, 'k'), c, r))
        P.append(K.tube([(s*.25,.15,1.02),(s*.20,.22,.93),(s*.05,.275,.98),(s*.02,.272,.86),(s*.035,.285,.745)], .0035, 'plastic_black', 4, .05, 2, caps=False))
    # sloping control panel with a trackball
    pan = slab(K.rrect(.38,.17,.014,2), .018, 'plastic_grey', bev=.003, caps='t'); art_ = dec('xray_keys', .345, .146, (0,0,.0184), FACE_UP); kn = [pan, art_]
    kn += [K.lathe([(.012,0),(.0115,.006),(.009,.008),(0,.0082)], m, 12, (x,-.046,.018)) for x, m in ((-.140,'em_green'),(-.105,'plastic_red'),(-.070,'plastic_grey'))]
    kn += [K.lathe([(.027,0),(.024,.003),(.0215,.003),(.021,.009),(.016,.0165),(.008,.020),(0,.021)], 'plastic_black', 14, (.125,-.03,.018))]
    P.append(K.xform(K.join(kn), (.03,-.21,.744), (6,0,-3))); P.append(bx((.36,.05,.014), (.03,-.142,.740), 'plastic_black', .003, 'b', rot=(0,0,-3)))
    P.append(K.tube([(.10,-.14,.748),(.16,-.02,.744),(.10,.14,.744),(.02,.27,.744),(.03,.28,.735)], .003, 'plastic_black', 4, .05, 2, caps=False))
    # somebody's night shift: a cup gone cold, forms, a pen, a two-way radio in its charger
    P.append(paper_cup((.52,-.12,.740)))
    f = [bx((.215,.30,.003), (0,0,0), 'cardboard', 0, 'b'), bx((.206,.285,.004), (.001,-.004,.003), 'paper', 0, 'bt'), dec('form', .206, .285, (.001,-.004,.0071), FACE_UP), bx((.07,.022,.012), (0,.137,.004), 'chrome', .003, 'b'), K.tube([(-.05,-.05,.0105),(.07,.02,.0105)], .0042, 'plastic_blue', 6)]
    P.append(K.xform(K.join(f), (-.47,-.17,.740), (0,0,11)))
    P += [bx((.075,.085,.035), (.55,.17,.740), 'plastic_black', .006, 'b', rot=(0,0,-14)), bx((.055,.032,.13), (.55,.165,.770), 'plastic_black', .006, 'b', 2, (-6,0,-14)), K.cyl(.0055, .075, (.566,.182,.895), 'plastic_black', 7, .002, rot=(-6,0,0)), K.quad(.034, .018, (.545,.139,.862), (-6,0,-14), 'em_amber')]
    P.append(stool((.10,-.62,0), turn=24)); return done(P)

def stool(loc, turn=0):
    """Swivel work stool with a low back rest: five-star base, gas lift, worn black seat."""
    P = []
    for i in range(5):
        a = 72*i+10; P.append(K.xform(loft([[(-.024,-.03,.075),(.024,-.03,.075),(.024,-.03,.115),(-.024,-.03,.115)], [(-.015,-.265,.062),(.015,-.265,.062),(.013,-.265,.082),(-.013,-.265,.082)]], 'plastic_black', cap0=False), rot=(0,0,a)))
        x, y = .258*math.sin(math.radians(a)), -.258*math.cos(math.radians(a)); P.append(castor((x,y,.002), .024, a*2.3))
    P.append(K.lathe([(.042,.066),(.044,.112),(.030,.125),(.026,.13),(.026,.31),(.0145,.312),(.0145,.42)], 'plastic_black', 12))
    P.append(bx((.17,.19,.022), (0,0,.405), 'paint_dark', .004, 't'))
    P.append(K.lathe([(.10,.424),(.168,.428),(.189,.448),(.186,.474),(.165,.487),(.10,.488),(0,.481)], 'leather_black', 18, sharp=70))
    P += [K.tube([(0,.06,.415),(0,.24,.42),(0,.262,.66)], .011, 'plastic_black', 6, .05, 3, caps=False), K.tube([(.06,-.04,.41),(.16,-.055,.405),(.205,-.06,.39)], .0055, 'chrome', 5, .02, 2)]
    P.append(K.xform(loft([[(x*a,y+(x*a)**2*-.9,z*a) for x, z in K.rrect(.34,.17,.06,3)] for a, y in ((.9,.020),(1,.006),(.98,-.012),(.8,-.022))], 'leather_black', 60), (0,.235,.70)))
    return K.xform(K.join(P), loc, (0,0,turn))

@prop('xray_monitor_screens', lod=1, solid=False)
def xray_monitor_screens():
    """The two pictures of `xray_monitor_desk` (same origin). Each is .512 x .320, 1 mm in front of the dark glass."""
    out = []
    for (c, r), name in zip(_MON, ('xray_a','xray_b')): out.append(K.xform(dec(name, *_MON_ACTIVE, (0,-.0074,0), emit=True), c, r))
    return K.join(out)

@prop('metal_detector', lod=.45, ao=.6, solid=False)
def metal_detector():
    """Walk-through arch: .76 clear, 2.20 high, walked through along Y. Collide with the two posts only: |x| .38-.48, |y| < .30."""
    P = []; D = .56
    for s in (-1,1):
        x = s*.43; P.append(K.xform(slab(K.rrect(.074,D-.10,.006,1), 1.98, 'laminate_white', bev=0, caps=''), (x,0,.03)))
        for e in (-1,1):                                                         # soft noses with a recessed light line
            nose = rounded([(-.043,0),(.043,0),(.043,.045),(.020,.066),(-.020,.066),(-.043,.045)], [0,0,.012,.012,.012,.012], 2)
            P.append(K.xform(slab(nose, 1.985, 'plastic_grey', caps=''), (x,-(D/2-.066)*-e,.025), (0,0,0 if e > 0 else 180)))
            y = e*(D/2+.0005); r = 0 if e < 0 else 180
            P += [K.quad(.020, 1.70, (x,y,1.06), (0,0,r), 'void_black'), K.xform(bx((.009,.004,1.66), (0,0,-.83), 'em_green', .0015, 'k'), (x,y,1.06), (0,0,r))]
        P.append(bx((.086+.05,D+.05,.012), (x,0,0), 'steel', .004, 'b')); P.append(K.xform(slab(K.rrect(.094,D+.012,.03,3), .10, 'plastic_black', bev=.004, caps='t'), (x,0,.010)))
        P += [bolt((x+dx*.054,dy*.27,.012), .008, 'steel') for dx in (-1,1) for dy in (-1,1)]
        P += [K.quad(.0016, 1.9, (x-s*.0372,y,1.03), (0,0,-90*s), 'paint_dark') for y in (-.10,.10)]                 # joints of the coil panels on the inner side
        P += [K.quad(.0016, 1.9, (x+s*.0372,y,1.03), (0,0,90*s), 'paint_dark') for y in (0,)]
    # header with the display
    head = rounded([(-.20,.0),(.20,.0),(.232,.03),(.232,.15),(.205,.178),(-.205,.178),(-.232,.15),(-.232,.03)], .014, 2)
    P.append(K.xform(along_x(head, -.482, .482, 'plastic_grey', bev=.006), (0,0,2.012)))
    P += [K.quad(.46, .128, (0,-.2328,2.102), mat='screen_black'), dec('md_head', .44, .110, (0,-.2336,2.102), emit=True)]
    P += [K.quad(.46, .10, (0,.2328,2.102), FACE_BACK, 'laminate_grey'), dec('brand_cx', .16, .04, (-.12,.2336,2.115), FACE_BACK), K.lathe([(.010,0),(.010,.004),(.0035,.005),(0,.005)], 'chrome', 10, (.17,.2325,2.10), (-90,0,0))]
    P += [dec('plate', .066, .042, (-.4708,.12,.36), FACE_L), K.quad(.012, .012, (.40,-.2328,2.055), mat='em_red')]
    return done(P)

@prop('roller_table', lod=.5, ao=.45)
def roller_table(length=1.5, top=BELT_Z):
    """Gravity roller conveyor, 1.50 along X, .72 wide, roller tops at .75 like the scanner's belt. Sections butt together."""
    P = []; r = .019; n = round(length/.0577); a = length/2
    P += many(K.lathe([(r,-.303),(r,.303)], 'steel', 10, rot=(90,0,0)), [(-a+(i+.5)*length/n,0,top-r) for i in range(n)])
    c = [(0,0),(.030,0),(.030,.004),(.004,.004),(.004,.096),(.030,.096),(.030,.100),(0,.100)]                          # C-section, open side out
    for s in (-1,1):
        P.append(K.xform(along_x([(s*y,z) for y, z in c][::s], -a, a, 'alu'), (0,s*.312,top-.088)))
        P.append(K.xform(along_x(rounded(rect(.014,.030), .006, 2), -a, a, 'plastic_grey'), (0,s*.330,top+.050)))
        P += [bx((.022,.004,.062), (x,s*.322,top-.008), 'steel_dark', 0, 'b') for x in (-a+.12,0,a-.12)]
        P += many(K.from_data([(.0085*math.cos(k*TAU/6),0,.0085*math.sin(k*TAU/6)) for k in range(6)], [list(range(6))], 'steel_dark', smooth=False), [(-a+(i+.5)*length/n,s*.3165,top-r,0 if s < 0 else 180) for i in range(n)])
        for x in (-a+.16,a-.16): P += [bx((.04,.04,top-.088-.05), (x,s*.322,.05), 'steel', .003, 'tb'), foot((x,s*.322,0), .055, .026)]
    for x in (-a+.16,a-.16): P.append(bx((.03,.61,.03), (x,0,.20), 'steel', .003))
    P.append(bx((length-.34,.03,.03), (0,0,.203), 'steel', .003))
    return done(P)

def _slot(x, z, tilt, side):
    """Handle opening in the short wall of a tote: a dark rounded shape lying in the sloping surface."""
    o = K.from_data([(a_,0,b_) for a_, b_ in K.rrect(.125,.028,.013,1)], [list(range(8))], 'void_black', smooth=False)
    return K.xform(K.xform(o, rot=(tilt,0,0)), (x,0,z), (0,0,side))

def _tote(seg=4, rim_only=False):
    """Rings of the grey security tote, .60 x .42 x .13: sloping walls and a rolled rim."""
    L, W, H = .60, .42, .13; o = lambda f, z, r: rring(L-.075*(1-f), W-.065*(1-f), r, z, seg)
    out = [o(.03,0,.040), o(.88,H-.026,.052), o(1.0,H-.022,.058), o(1.0,H-.003,.058), o(.975,H,.056), o(.90,H-.002,.050), o(.10,.012,.040)]
    if rim_only: out = [o(.60,H-.058,.050)]+out[1:5]
    return out

@prop('tray', lod=.5, ao=.25)
def tray():
    """Security tote. Long side along X, so it lies the right way round on a belt that runs along X."""
    P = [loft(_tote(), 'plastic_grey', 40, cap0=False)]
    for s in (-1,1): P += [_slot(s*.2899, .084, 17, 90*s), _slot(s*.2843, .084, -14.5, -90*s)]
    P.append(dec('plate', .09, .057, (0,-.1957,.062), (14.9,0,0), part=(0,0,1,.55)))
    return done(P)

@prop('tray_stack', lod=.5, ao=.3)
def tray_stack(n=6):
    """n totes, nested, never quite square to each other."""
    R = random.Random(4); P = []; step = .029
    for i in range(n):
        full = i in (0, n-1); o = loft(_tote(3, not full), 'plastic_grey', 40, cap0=False, cap1=i == n-1)
        if i == 0: cull(o, lambda c, n_: n_.z > .2 or n_.length < .1)
        P.append(K.xform(o, (R.uniform(-.0015,.0015),R.uniform(-.0015,.0015),i*step), (0,0,R.uniform(-.35,.35))))
    for s in (-1,1): P.append(_slot(s*.2843, .084+step*(n-1), -14.5, -90*s))
    return done(P)

@prop('divest_table', lod=.5, ao=.5)
def divest_table():
    """Stainless table where coats and laptops go into trays: 1.50 x .74, top at .75, sign on the front."""
    P = [bx((1.50,.74,.035), (0,0,.715), 'steel', .006, seg=2), bx((1.50,.012,.11), (0,.364,.748), 'steel', .004, 'b'), bx((1.44,.012,.075), (0,-.345,.642), 'steel', .003, 't')]
    P += [bx((1.32,.60,.018), (0,.01,.20), 'steel', .004, 'b'), bx((1.504,.014,.022), (0,-.372,.722), 'plastic_black', .005, 'k')]
    for x in (-.69,.69):
        for y in (-.31,.31): P += [K.tube([(x,y,.052),(x,y,.716)], .019, 'steel', 12, caps=False), foot((x,y,0), .056, .024)]
    P += [bx((.62,.006,.170), (0,-.354,.500), 'laminate_white', .002, 'k'), dec('divest', .60, .159, (0,-.3576,.585))]
    P += [bx((.03,.004,.05), (x,-.353,.655), 'steel', 0, 'k') for x in (-.24,.24)]
    return done(P)

BARRIER = dict(w=1.38, z0=.10, z1=1.40)                                          # glass between the posts of one 1.50 m bay

@prop('glass_barrier', lod=.6, ao=.4)
def glass_barrier():
    """One 1.50 m bay of a 1.45 m high screen between lanes: two steel posts, clamps, the pane's polished edge and its row of
    safety squares. The pane itself is `glass_barrier_pane` on the same origin."""
    P = []; b = BARRIER; h = b['w']/2
    for s in (-1,1):
        P += [K.lathe([(.025,.008),(.025,1.437),(.022,1.445),(0,1.445)], 'steel', 11, (s*.75,0,0)), slab(K.rrect(.13,.13,.012,1), .008, 'steel', bev=.002, caps='t')]; K.xform(P[-1], (s*.75,0,0))
        P += [K.lathe([(.008,0),(.007,.004),(0,.0045)], 'steel', 5, (s*.75+dx*.047,dy*.047,.008)) for dx in (-1,1) for dy in (-1,1)]
        P += [bx((.050,.034,.052), (s*(h+.004),0,z), 'steel', .004, 'r' if s > 0 else 'l') for z in (.24,.72,1.20)]
        P.append(K.quad(.012, b['z1']-b['z0'], (s*h,0,(b['z0']+b['z1'])/2), (0,0,90*s), 'glass_green'))
    P.append(K.quad(2*h, .012, (0,0,b['z1']), FACE_UP, 'glass_green'))
    n = 14                                                                         # squares stand off the pane by half its thickness, so both sides see them in front
    for f in (-1,1): P += [K.quad(.034, .034, (-h+.07+(2*h-.14)*i/(n-1),f*.0012,1.02), (0,0,0 if f < 0 else 180), 'laminate_white') for i in range(n)]
    return done(P)

@prop('glass_barrier_pane', lod=1, solid=False)
def glass_barrier_pane():
    """See-through part of `glass_barrier`: one single-sided sheet for `m.window(...)`, UV = (metres along, metres above the floor).
    Do not place it as an opaque prop."""
    b = BARRIER; return pane([(-b['w']/2,0),(b['w']/2,0)], b['z0'], b['z1'])

# ====================================================================================================================
# Baggage claim. The belt follows a racetrack: two straights joined by two half circles, run anticlockwise seen from above,
# so that bags on the front straight (-Y) travel towards +X.
# ====================================================================================================================
LOOP = dict(half=2.80, radius=1.055, width=1.05, top=.42, plates=72)
LOOP['length'] = 4*LOOP['half']+TAU*LOOP['radius']                                # 17.829 m

def loop_point(s, t=0.0):
    """Centreline position (x,y) at distance s along the direction of travel, pushed outwards by t. s = 0 is the start of the
    front straight at (-half,-radius)."""
    a, r = LOOP['half'], LOOP['radius']; s %= LOOP['length']; h = math.pi*r
    if s < 2*a: return -a+s, -r-t
    s -= 2*a
    if s < h: q = s/r-math.pi/2; return a+(r+t)*math.cos(q), (r+t)*math.sin(q)
    s -= h
    if s < 2*a: return a-s, r+t
    q = (s-2*a)/r+math.pi/2; return -a+(r+t)*math.cos(q), (r+t)*math.sin(q)

def _loop_stations(arc=18, straight=4):
    a, h = 2*LOOP['half'], math.pi*LOOP['radius']; one = [a*i/straight for i in range(straight)]+[a+h*i/arc for i in range(arc)]
    return one+[s+a+h for s in one]

def loop_sweep(profile, mat, arc=18, sharp=40):
    """Sweep an open (t,z) profile round the racetrack; t is measured outwards from the centreline. The visible side is on the left of
    the way the profile is drawn (t to the right, z up): outwards looks up, downwards looks outwards."""
    S = _loop_stations(arc); S = S+[LOOP['length']-1e-6]
    return upright(loft([[(*loop_point(s,t), z) for t, z in profile] for s in S], mat, sharp, cap0=False, cap1=False, closed=False))

@prop('carousel', lod=.4, ao=.6)
def carousel():
    """Static part of the reclaim belt, 9.00 x 3.40 m: skirt, bumpers, island. Place `carousel_belt` on the same origin."""
    P = []; w = LOOP['width']/2; z = LOOP['top']; inner = LOOP['radius']-w
    # outer side, from the belt edge over the rubber bumper and down the steel skirt to a recessed plinth
    P.append(loop_sweep([(w-.03,z-.03),(w+.004,z-.03),(w+.004,z+.012)], 'steel_dark'))
    P.append(loop_sweep([(w+.002,z+.010),(w+.012,z+.024),(w+.045,z+.030),(w+.090,z+.026),(w+.113,z+.010),(w+.120,z-.018),(w+.113,z-.046),(w+.092,z-.060)], 'plastic_black', sharp=60))
    P.append(loop_sweep([(w+.094,z-.056),(w+.094,.115),(w+.088,.107),(w+.05,.107)], 'steel'))
    P.append(loop_sweep([(w+.052,.110),(w+.052,.0)], 'paint_dark'))
    # island: inner bumper, then a stainless cover rising to a flat lid
    P.append(loop_sweep([(-w-.002,z-.03),(-w-.004,z+.012),(-w-.020,z+.028),(-w-.050,z+.028),(-w-.062,z+.012)][::-1], 'plastic_black', sharp=60))
    r0 = inner-.055; a = LOOP['half']; n = 12
    ring = lambda r, zz: [(a+r*math.cos(q), r*math.sin(q), zz) for q in (math.pi*(k/n-.5) for k in range(n+1))]+[(-a+r*math.cos(q), r*math.sin(q), zz) for q in (math.pi*(k/n+.5) for k in range(n+1))]
    P.append(loft([ring(r0,z+.010), ring(r0-.006,z+.075), ring(r0-.018,z+.088), ring(.16,z+.150), ring(.13,z+.152)], 'steel', 25, cap0=False))
    # joints: the skirt is made of 1.4 m sheets, the island cover of 1.12 m ones
    t = w+.0945; st = [i*1.4 for i in range(5)]; h = math.pi*LOOP['radius']; joints = [s for s in st]+[5.6+h*k/3 for k in (1,2)]; joints += [s+5.6+h for s in joints]
    for s in joints:
        x, y = loop_point(s, t+.0004); x2, y2 = loop_point(s, t+1); ang = math.degrees(math.atan2(y2-y, x2-x))+90
        P.append(K.quad(.004, z-.056-.115, (x,y,(z-.056+.115)/2), (0,0,ang), 'void_black'))
        P += [K.xform(K.from_data([(.008*math.cos(k*TAU/6)+dx,0,.008*math.sin(k*TAU/6)) for k in range(6)], [list(range(6))], 'chrome', smooth=False), (x,y,zz), (0,0,ang)) for dx in (-.030,.030) for zz in (.140,.335)]
    for i in range(-2,3):
        x = i*1.12
        for sy in (-1,1): P.append(loft([[(x-.0025,sy*(r0-.0185),z+.0886),(x+.0025,sy*(r0-.0185),z+.0886)],[(x-.0025,sy*.16,z+.1506),(x+.0025,sy*.16,z+.1506)]][::1 if sy < 0 else -1], 'void_black', cap0=False, cap1=False, closed=False))
        P.append(K.quad(.005, .32, (x,0,z+.1526), FACE_UP, 'void_black'))
    # a folded notice on the island, readable from both sides
    for s, r in ((-1,0),(1,180)):
        P.append(K.xform(K.join([bx((.78,.004,.262), (0,0,0), 'steel', 0, 'bk'), dec('alike', .75, .24, (0,-.0026,.134))]), (-1.68 if s < 0 else -1.68,s*.062,z+.150), (-14,0,r)))
    # labels and emergency stops on the skirt, where a hand would look for them
    for s in (.7,3.5,5.6+h/2,5.6+h+2.1,5.6+h+4.9,11.2+1.5*h):
        x, y = loop_point(s, t+.001); x2, y2 = loop_point(s, t+1); P.append(dec('nosit', .15, .075, (x,y,.275), (0,0,math.degrees(math.atan2(y2-y,x2-x))+90)))
    for s in (4.9, 5.6+h+.7):
        x, y = loop_point(s, t); P.append(mushroom((x,y,.265), (0,0,0 if y < 0 else 180)))
    return done(P)

@prop('carousel_belt', lod=.35, ao=.3, solid=False)
def carousel_belt():
    """The moving top of `carousel`: 72 overlapping crescent plates of rubber, pitch .24762 m, closed loop of 17.829 m.
    UV.x = distance s along the centreline in the direction of travel, UV.y = offset outwards from it (both metres), so a vertex
    shader can slide the plates for real: position.xz = loop(s + phase) + outward * uv.y, with phase in [0, pitch)."""
    n = LOOP['plates']; L = LOOP['length']; p = L/n; w = LOOP['width']/2; z = LOOP['top']; m = 8; bulge = .17
    rows = [(0,-.008),(.002,-.002),(.009,0)]                                  # foot of the step, worn rounded nose, then the plate falls to the next foot
    V = []; F = []; U = []; worn = []
    for i in range(n+1):
        for ds, dz in rows if i < n else rows[:1]:
            for j in range(m+1):
                t = -w+2*w*j/m; s = i*p+ds-bulge*(t/w)**2+bulge*.5; V.append((*loop_point(s,t), z+dz)); U.append((s,t))
    q = m+1
    for r in range(n*3):
        for j in range(m): F.append([r*q+j, (r+1)*q+j, (r+1)*q+j+1, r*q+j+1]); 
        if r%3 == 0: worn += range(len(F)-m, len(F))
    F = [f[::-1] for f in F]
    o = K.from_data(V, F, 'paint_dark', [[U[k] for k in f] for f in F], 'carousel_belt', sharp=25); K.set_mat(o, 'plastic_grey', worn); return o

@prop('baggage_hatch', lod=.4, ao=.5)
def baggage_hatch():
    """Where the bags come from: a steel hood on the wall with two rubber strip curtains and a short feeder belt.
    Stands against a wall in the plane y = 0 and reaches .42 m into the room (the feeder .74 m); 1.44 wide, 1.52 high."""
    P = []; W, H, z0 = 1.10, .84, .46; hw = .70; top = 1.46; D = .42
    arch = [(hw,0),(hw,top-.10),(hw-.10,top),(-hw+.10,top),(-hw,top-.10),(-hw,0),(-W/2,0),(-W/2,z0+H),(W/2,z0+H),(W/2,0)]
    P.append(cull(along_y(rounded(arch, [0,.03,.03,.03,.03,0,0,.02,.02,0], 3), -D, 0, 'steel', bev=.005, seg=2), lambda c, n: n.y > .9))
    P.append(along_y(rounded([(W/2+.055,0),(W/2+.055,z0+H+.055),(-W/2-.055,z0+H+.055),(-W/2-.055,0),(-W/2+.002,0),(-W/2+.002,z0+H-.002),(W/2-.002,z0+H-.002),(W/2-.002,0)], [0,.03,.03,0,0,.02,.02,0], 3), -D-.016, -D+.01, 'plastic_black', bev=.004, caps='t'))
    P += [K.quad(W, z0+H, (0,-.004,(z0+H)/2), mat='void_black')]
    lin = [(-W/2+.001,z0-.05),(-W/2+.001,z0+H-.001),(W/2-.001,z0+H-.001),(W/2-.001,z0-.05)]
    P.append(loft([[(x,y,z) for x, z in lin] for y in (0,-.14,-.28,-D+.01)][::-1], 'paint_dark', cap0=False, cap1=False, closed=False))
    P.append(K.xform(K.join(curtain(W-.02, H-.03, 11, 21, (.17,.10), 1, sway=1.8)), (0,-D+.055,z0+H-.004), (0,0,-90)))
    P.append(K.xform(K.join(curtain(W-.02, H-.03, 11, 22, None, 1, sway=1.5)), (0,-D+.27,z0+H-.004), (0,0,-90)))
    # feeder: side plates, a short belt over two rollers, and the skirt below
    side = rounded([(0,.36),(-.71,.36),(-.745,.395),(-.745,.44),(-.715,.482),(0,.482)], [0,.02,.02,.02,.02,0], 2)
    for s in (-1,1): P.append(K.xform(slab([(y,z) for y, z in side][::-1], .03, 'steel', bev=.003), (s*.515-.015,0,0), (90,0,90)))
    r = .036; zc = z0-r; pth = [(0,z0),(-.35,z0),(-.70,z0)]+[(-.70-r*math.sin(a), zc+r*math.cos(a)) for a in (math.pi*k/6 for k in range(1,7))]+[(-.30,zc-r)]
    P.append(loft([[(x,y,z) for y, z in pth] for x in (-.497,.497)], 'plastic_black', 30, cap0=False, cap1=False, closed=False))
    P += [bx((1.0,.50,.36), (0,-.25,0), 'steel', .004, 'bkt'), bx((1.03,.47,.06), (0,-.25,0), 'paint_dark', 0, 'bkt')]
    # hazard edge, notices, lamp
    n = 8
    for i in range(n): P.append(dec('hazard', 1.09/n, .030, (-1.09/2+(i+.5)*1.09/n,-D-.0166,z0+H+.028)))
    P += [dec('nosit', .088, .044, (-.652,-D-.0008,1.00)), dec('pinch', .062, .062, (.652,-D-.0008,1.00)), mushroom((.652,-D,.80))]
    P.append(K.lathe([(.040,0),(.040,.008),(.034,.012),(.034,.020)], 'plastic_black', 16, (.40,-.20,top-.001))); P.append(K.lathe([(.032,0),(.033,.045),(.027,.058),(.012,.064),(0,.065)], 'em_amber', 14, (.40,-.20,top+.019)))
    return done(P)

# ====================================================================================================================
# Duty-free. Glass is opaque at run time, so a bottle is built the way it looks: a clear heavy foot, the colour of the liquid
# up to the fill line, clear glass and a stopper above. Labels are artwork bent a hair in front of the glass.
# ====================================================================================================================
def soften(line, r, seg=1):
    """Round the inner corners of an open (radius,height) profile."""
    out = [line[0]]
    for a, p, b in zip(line, line[1:], line[2:]):
        a, p, b = Vector(a), Vector(p), Vector(b); d = min(r, (a-p).length*.45, (b-p).length*.45); u, v = p+(a-p).normalized()*d, p+(b-p).normalized()*d
        out += [tuple(u*(1-t)**2+p*2*t*(1-t)+v*t*t) for t in (k/seg for k in range(seg+1))]
    return out+[line[-1]]

def turned(parts, seg, arc=360, soft=0.0):
    """Lathe in several materials: parts = [(material, [(r,z), ...]), ...]. With arc < 360 only a front segment is made, which is
    all that a shelf ever shows; `soft` rounds the corners for bottles that are seen from close by."""
    out = []
    for m, line in parts:
        if soft: line = soften(line, soft)
        o = K.lathe(line, m, seg, sharp=40, arc=arc); out.append(K.xform(o, rot=(0,0,-90-arc/2)))
    return out

def label(name, r, z0, z1, seg, arc, facets):
    """Label over the middle `facets` facets of a turned() bottle, so that it lies parallel to them."""
    return wrap(name, r+.0007, z0, z1, arc/seg*facets, facets)

# parts: (material, (radius,height) profile); lab: artwork, lower and upper edge
_SPIRITS = dict(
    whisky=dict(parts=[('glass_clear',[(.0345,0),(.0375,.006),(.0375,.014)]), ('glass_amber',[(.0375,.014),(.0375,.166),(.0325,.192),(.0145,.226)]), ('glass_clear',[(.0145,.226),(.0145,.262)]), ('plastic_black',[(.0160,.262),(.0160,.296),(0,.297)])], lab=('lb_whisky',.040,.146)),
    malt=dict(parts=[('glass_clear',[(.041,0),(.045,.006),(.045,.016)]), ('glass_amber',[(.045,.016),(.0435,.124),(.036,.150),(.0165,.170)]), ('glass_clear',[(.0165,.170),(.0165,.207)]), ('wood_walnut',[(.0195,.207),(.0205,.236),(0,.240)])], lab=('lb_malt',.034,.117)),
    rum=dict(parts=[('glass_clear',[(.036,0),(.039,.005),(.039,.014)]), ('glass_amber',[(.039,.014),(.039,.122),(.032,.158),(.0155,.206)]), ('glass_clear',[(.0155,.206),(.0155,.240)]), ('plastic_red',[(.0170,.240),(.0170,.270),(0,.271)])], lab=('lb_rum',.034,.112)),
    vodka=dict(parts=[('glass_blue',[(.032,0),(.0355,.005),(.0355,.030)]), ('glass_clear',[(.0355,.030),(.0355,.216),(.030,.234),(.0140,.246),(.0140,.285)]), ('chrome',[(.0165,.285),(.0165,.318),(0,.319)])], lab=('lb_vodka',.052,.194)),
    gin=dict(parts=[('glass_clear',[(.036,0),(.0405,.006),(.0405,.018)]), ('glass_green',[(.0405,.018),(.0420,.152),(.036,.172),(.0155,.184)]), ('glass_clear',[(.0155,.184),(.0155,.212)]), ('alu',[(.0190,.212),(.0190,.243),(0,.244)])], lab=('lb_gin',.040,.135)),
    wine=dict(parts=[('glass_green',[(.034,0),(.0375,.005),(.0375,.182),(.032,.212),(.0155,.244),(.0145,.262)]), ('plastic_red',[(.0155,.262),(.0155,.307),(0,.308)])], lab=('lb_wine',.052,.146)),
)

def spirit(kind, seg=6, arc=204, soft=0.0):
    """A bottle of spirits. The default is the shelf version (front only, no underside); seg=12, arc=360, soft=.005 is the close-up one."""
    d = _SPIRITS[kind]; parts = [(m, list(l)) for m, l in d['parts']]
    if not soft: parts[0] = (parts[0][0], parts[0][1][1:]) if len(parts[0][1]) > 2 else parts[0]; parts[0][1][0] = (parts[0][1][0][0], 0)
    name, z0, z1 = d['lab']; r = max(p[0] for _, l in parts for p in l if z0-.02 < p[1] < z1+.05)
    return K.join(turned(parts, seg, arc, soft)+[label(name, r, z0, z1, seg, arc, 4 if seg > 5 else 2)])

def _ellipse(a, b, z, seg): return [(a*math.cos(TAU*(i+.5)/seg), b*math.sin(TAU*(i+.5)/seg), z) for i in range(seg)]

def cognac(seg=8, soft=False):
    """Flat round decanter with a brass ball for a stopper."""
    E = lambda a, b, z: _ellipse(a, b, z, seg); body = [E(.056,.034,.016),E(.074,.038,.058),E(.076,.038,.094),E(.062,.033,.130),E(.0155,.0145,.164)]
    if soft: body[1:4] = [E(.068,.0368,.038),E(.0755,.0382,.064),E(.0772,.0386,.082),E(.0755,.038,.100),E(.066,.0348,.126),E(.050,.029,.143),E(.026,.020,.155)]
    P = [loft([E(.050,.031,0),E(.056,.034,.016)], 'glass_clear', cap0=False, cap1=False), loft(body, 'glass_amber', cap0=False, cap1=False), loft([E(.0155,.0145,.164),E(.0145,.0145,.200)], 'glass_clear', cap0=False, cap1=False)]
    ball = [(.0185,.198),(.0125,.206),(.0215,.227),(.013,.245),(0,.250)] if not soft else [(.0185,.197),(.0185,.203),(.012,.206),(.019,.216),(.0215,.227),(.019,.239),(.010,.247),(0,.250)]
    P.append(K.lathe(ball, 'brass', 8 if not soft else 16, sharp=50))
    u0, v0, u1, v1 = art('lb_cognac'); n = 4; V = []; F = []; T = []
    for z in (.054,.110):
        for i in range(n+1): x = (-.5+i/n)*.080; V.append((x, -.0392*math.sqrt(max(0,1-(x/.0772)**2))-.0014, z))
    for i in range(n): a, b = u0+(u1-u0)*i/n, u0+(u1-u0)*(i+1)/n; F.append([i,i+1,n+2+i,n+1+i]); T.append([(a,v0),(b,v0),(b,v1),(a,v1)])
    P.append(K.from_data(V, F, 'decal', T)); return K.join(P)

def flacon(kind, fine=False):
    """Six invented perfume bottles, a..f. `fine` is for the ones that can be picked out at arm's length."""
    s = 12 if fine else 8; P = []
    if kind == 'a':                                                               # NOCTUELLE: dark drop on a brass foot, a moon for a stopper
        body = [(.018,.007),(.034,.018),(.0425,.034),(.0425,.047),(.034,.064),(.010,.078)]; moon = [(0,-.021),(.0165,-.013),(.0215,0),(.0165,.013),(0,.021)]
        if fine: s = 11; body = [(.018,.007),(.029,.0135),(.0375,.022),(.0425,.034),(.0430,.044),(.0395,.055),(.0315,.066),(.018,.0755),(.010,.078)]; moon = [(.0215*math.sin(math.pi*i/5), -.0215*math.cos(math.pi*i/5)) for i in range(6)]
        P = [K.lathe([(.022,0),(.022,.004),(.018,.008)], 'brass', s), K.lathe(body, 'glass_amber', s, sharp=60), K.lathe([(.0125,.077),(.0125,.084),(.008,.086)], 'brass', s), K.lathe(moon, 'brass', s-1 if fine else s, (0,0,.104), sharp=60), dec('fl_a', .036, .0254, (0,-.0434,.041))]
    elif kind == 'b':                                                             # AUREL VANE: tall slab with a thick foot
        r = lambda w, d, z: rring(w, d, .005, z, 2 if fine else 1)
        P = [loft([r(.060,.027,0),r(.064,.030,.003),r(.064,.030,.015)], 'glass_clear', cap0=False, cap1=False), loft([r(.064,.030,.015),r(.064,.030,.090)], 'glass_blue', cap0=False, cap1=False), loft([r(.064,.030,.090),r(.064,.030,.103),r(.058,.025,.107)], 'glass_clear', cap0=False)]
        P += [bx((.026,.022,.036), (0,0,.109), 'chrome', .002, 'b'), dec('fl_b', .035, .044, (0,-.0156,.053))]
    elif kind == 'c':                                                             # SOLACE: a standing disc of rose glass
        d = [(0,-.014),(.036,-.014),(.0455,-.006),(.0455,.006),(.036,.014),(0,.014)]
        P = [K.xform(K.lathe(d if not fine else [(0,-.014),(.034,-.014),(.0415,-.0105),(.0455,-.004),(.0455,.004),(.0415,.0105),(.034,.014),(0,.014)], 'glass_rose', 18 if fine else 14, rot=(90,0,0)), (0,0,.0465)), bx((.046,.026,.007), (0,0,0), 'glass_clear', .002, 'b')]
        P += [K.lathe([(.0085,.089),(.0085,.098),(.0135,.099),(.0135,.125),(0,.126)], 'brass', min(s,10)), dec('fl_c', .050, .0235, (0,-.0146,.046))]
    elif kind == 'd':                                                             # 3.14: a heavy cube with a black cube on top
        r = lambda w, z: rring(w, w, .004, z, 2 if fine else 1)
        P = [loft([r(.050,0),r(.054,.003),r(.054,.014)], 'glass_clear', cap0=False, cap1=False), loft([r(.054,.014),r(.054,.050)], 'glass_amber', cap0=False, cap1=False), loft([r(.054,.050),r(.054,.060),r(.050,.063)], 'glass_clear', cap0=False)]
        P += [bx((.034,.034,.030), (0,0,.065), 'screen_black', .002, 'b'), dec('fl_d', .034, .034, (0,-.0276,.033))]
    elif kind == 'e':                                                             # VESPERINE: fluted drop, tall green stopper
        n = 2*(11 if fine else 9); R = lambda r, z: [(r*(1.05-.10*(i%2))*math.cos(TAU*i/n), r*(1.05-.10*(i%2))*math.sin(TAU*i/n), z) for i in range(n)]
        P = [loft([R(.027,0),R(.034,.024),R(.031,.050),R(.0095,.092)] if not fine else [R(.026,0),R(.0305,.006),R(.0345,.024),R(.0320,.048),R(.0190,.078),R(.0095,.092)], 'glass_green', 18, cap0=False, cap1=False)]
        P += [K.lathe([(.013,.091),(.013,.097),(.007,.101)], 'brass', 8), K.lathe([(.006,.100),(.0135,.115),(.0105,.140),(0,.160)] if not fine else [(.006,.100),(.0125,.109),(.0137,.119),(.0110,.140),(.0045,.157),(0,.160)], 'glass_green', s-2, sharp=60), dec('fl_e', .034, .0204, (0,-.0372,.026), (-3,0,0))]
    else:                                                                         # LINDEN HOUR: white ceramic, wooden cap
        P = [K.lathe([(.027,0),(.027,.080),(.012,.082)] if not fine else [(.024,0),(.027,.003),(.027,.077),(.025,.081),(.012,.082)], 'ceramic_white', s), K.lathe([(.0165,.082),(.0165,.109),(0,.110)], 'wood_oak', s), wrap('fl_b', .0276, .022, .056, 90, 2 if not fine else 4)]
    return K.join(P)

def carton(name, w, d, h, bev=0):
    """Printed box: the artwork on the front, its left edge column wrapped round the sides, its top edge drawn out over the lid."""
    y = d/2; side = (0,0,.10,1)
    return K.join([dec(name, w, h, (0,-y,h/2)), dec(name, d, h, (-w/2,0,h/2), FACE_L, part=side), dec(name, d, h, (w/2,0,h/2), FACE_R, part=side), dec(name, w, d, (0,0,h), FACE_UP, part=(0,0,1,.06))])

_CARTONS = dict(noct=('ct_noct',.075,.055,.120), vane=('ct_vane',.072,.045,.122), sol=('ct_sol',.082,.045,.118), rose=('ct_rose',.080,.060,.108), tube=('ct_malt',.096,.096,.262),
                choc=('ct_choc',.210,.150,.034), chocup=('ct_choc',.210,.034,.122), tea=('ct_tea',.082,.082,.106), mint=('ct_mint',.120,.070,.022))

def stock(kind, seg=6):
    """One article for a shelf, cheap enough to repeat fifty times. seg: facets of a bottle."""
    if kind in _SPIRITS: return spirit(kind, seg)
    if kind == 'cognac': return cognac(seg+2)
    if kind == 'behind': return K.join(turned([('glass_amber',[(.036,0),(.036,.168),(.0145,.226),(.0145,.262)]), ('plastic_black',[(.016,.262),(.016,.296)])], 2, 170))     # the bottle behind the bottle
    if kind.startswith('fl_'): return flacon(kind[3])
    return carton(*_CARTONS[kind])

def fill(shelves, seed, front=-.10, seg=6):
    """Stock shelves: [(z, [(kind, count, pitch, options), ...]), ...]. A row is centred and nudged by hand.
    Options: s = scale, y = depth, up = layers stacked on each other, turn = extra rotation. Kind 'gap' leaves room for what has been sold."""
    R = random.Random(seed); out = []; cache = {}
    for z, row in shelves:
        x = -sum(r[1]*r[2] for r in row)/2
        for kind, n, p, *opt in row:
            o = opt[0] if opt else {}; sc = o.get('s',1); loose = 5 if kind in _SPIRITS or kind.startswith('fl_') else 1.6
            for i in range(n):
                if kind != 'gap':
                    if kind not in cache: cache[kind] = stock(kind, seg)
                    hgt = _CARTONS[kind][3]*sc if kind in _CARTONS else 0
                    for k in range(o.get('up',1)):
                        out.append(K.copy(cache[kind], (x+p/2+R.uniform(-.003,.003), o.get('y',front)+R.uniform(-.005,.005), z+k*hgt), (0,0,R.uniform(-loose,loose)+o.get('turn',0)), sc))
                x += p
    for o in cache.values(): K.delete(o)
    return out

def _shelf_carcass(header):
    """Back-lit unit 1.20 x .42 x 2.20: dark carcass, five levels, a glowing back panel between frosted edges, price rails."""
    P = []; W, D, H = 1.20, .42, 2.20; f, b = -D/2, D/2; lev = (.34,.68,1.02,1.36,1.70)
    for s in (-1,1): P.append(bx((.025,D,H), (s*(W/2-.0125),0,0), 'laminate_dark', .003, 'bk'))
    P += [bx((W-.05,.02,.27), (0,f+.036,.06), 'laminate_dark', .003, 'lrbk'), K.quad(W-.05, .06, (0,f+.075,.03), mat='void_black'), K.quad(.003, .262, (0,f+.0258,.196), mat='void_black')]
    P += [bx((.16,.012,.012), (x,f+.018,.285), 'brass', .004, 'k') for x in (-.29,.29)]
    P += [bx((W-.05,D-.03,.17), (0,.015,2.03), 'laminate_dark', .003, 'lrk'), dec(header, 1.02, .132, (0,f+.0292,2.115), emit=True)]
    for i, z in enumerate(lev):
        top = (lev[i+1]-.018) if i < 4 else 2.03; e = f+.046 if i else f+.026
        P.append(K.quad(W-.05, top-z-.036, (0,b-.035,(z+top)/2), mat='em_shelf')); P += [K.quad(W-.05, .018, (0,b-.0355,zz), mat='laminate_white') for zz in (z+.009,top-.009)]
        P.append(bx((W-.052,D-.085,.018), (0,.020,z-.018), 'laminate_white', .002, 'lrk') if i else bx((W-.052,D-.03,.018), (0,.012,z-.018), 'laminate_white', .002, 'lrkb'))
        if i: P.append(bx((W-.052,.006,.008), (0,e+.012,z-.026), 'em_shelf', .002, 'kt'))
        P += [bx((W-.052,.010,.030), (0,e,z-.027), 'alu', .002, 'k'), dec('price_a' if i%2 else 'price_b', 1.10, .0245, (0,e-.0056,z-.012))]
    return P, lev

@prop('shelf_bay', lod=.4, ao=.35)
def shelf_bay():
    """Back-lit shelving with spirits: 1.20 wide, .42 deep, 2.20 high. Stands with its back to a wall or to another bay; repeats every 1.20 m."""
    P, z = _shelf_carcass('hdr_spirits'); b = dict(y=.02)
    rows = [[('whisky',4,.116,dict(s=1.08)),('gap',1,.03),('rum',4,.118,dict(s=1.14))],
            [('whisky',5,.090),('gin',3,.100),('wine',3,.092)],
            [('cognac',3,.164),('gap',1,.03),('rum',2,.092),('gap',1,.092),('rum',1,.092),('malt',2,.104)],
            [('tube',3,.106),('malt',4,.104),('gap',1,.03),('whisky',4,.090)],
            [('vodka',4,.086),('gap',1,.086),('vodka',1,.086),('gap',1,.02),('tube',2,.108),('gin',3,.098)]]
    P += fill(list(zip(z, rows)), 3); P += fill([(z[i], [('behind',8 if i%2 else 7,.126,b)]) for i in range(5)], 8)
    return done(P)

@prop('shelf_bay_b', lod=.4, ao=.35)
def shelf_bay_b():
    """The same unit with perfume, tea and chocolate."""
    P, z = _shelf_carcass('hdr_parfum')
    rows = [[('chocup',2,.216,dict(up=2)),('gap',1,.03),('tea',5,.090,dict(up=2)),('mint',1,.13,dict(up=6))],
            [('choc',2,.222,dict(up=5,y=-.06)),('gap',1,.02),('tea',3,.090,dict(up=2)),('choc',1,.222,dict(up=3,y=-.06)),('mint',1,.13,dict(up=4))],
            [('noct',4,.082,dict(up=2)),('fl_a',2,.098),('gap',1,.02),('vane',4,.078),('fl_b',2,.082)],
            [('sol',4,.088,dict(up=2)),('fl_c',2,.104),('gap',1,.02),('fl_d',3,.074),('rose',3,.086,dict(up=2))],
            [('vane',4,.078,dict(up=2)),('fl_e',3,.088),('fl_f',2,.074),('gap',1,.03),('noct',4,.082)]]
    P += fill(list(zip(z, rows)), 5); P += fill([(z[2], [('noct',4,.09,dict(y=.03)),('gap',1,.3),('vane',4,.09,dict(y=.03))]), (z[4], [('sol',10,.105,dict(y=.03,s=1.25))])], 6)
    return done(P)

@prop('gondola', lod=.4, ao=.4)
def gondola():
    """Low island display, 1.30 x .90 m and 1.18 high, stocked on both long sides: chocolate, tea, miniatures."""
    P = []; W = 1.30; lev = ((.16,.43),(.47,.33),(.76,.235))                       # (shelf height, half depth of its front edge)
    P += [bx((W-.06,.80,.10), (0,0,0), 'void_black', 0, 'bt'), bx((W,.90,.06), (0,0,.10), 'laminate_dark', .006), bx((W-.05,.05,.87), (0,0,.16), 'laminate_white', .003, 'lrbt')]
    for s in (-1,1):                                                              # cheeks that step in with the shelves
        o = [(.45,.16),(.45,.30),(.35,.60),(.255,.90),(.12,1.05),(-.12,1.05),(-.255,.90),(-.35,.60),(-.45,.30),(-.45,.16)]
        P.append(upright(along_x(rounded(o, [0,.05,.05,.05,.03,.03,.05,.05,.05,0], 2), s*(W/2-.014)-.011, s*(W/2-.014)+.011, 'wood_walnut', bev=.003)))
    for f in (0,180):
        side = []
        for i, (z, d) in enumerate(lev):
            if i: side += [bx((W-.052,d-.02,.018), (0,-(d+.02)/2,z-.018), 'laminate_white', .002, 'lrk'), bx((W-.052,.006,.008), (0,-d+.012,z-.026), 'em_shelf', .002, 'kt')]
            side += [bx((W-.052,.010,.030), (0,-d-.004,z-.026), 'alu', .002, 'k'), dec('price_b' if i%2 else 'price_a', 1.18, .0245, (0,-d-.0096,z-.011))]
        g = 0 if f == 0 else 1
        rows = [[('choc',2,.222,dict(up=6-g,y=-.345)),('gap',1,.02),('tea',4,.088,dict(up=2,y=-.375)),('choc',1,.222,dict(up=4,y=-.345))],
                [('mint',3,.128,dict(up=5+g,y=-.285)),('gap',1,.02),('chocup',2,.216,dict(up=1,y=-.27,turn=0)),('gap',1,.02),('tea',3,.088,dict(up=2,y=-.27))],
                [('gin',3,.076,dict(s=.62,y=-.185)),('whisky',5,.060,dict(s=.60,y=-.185)),('gap',1,.05),('rum',4,.064,dict(s=.62,y=-.185)),('vodka',4,.058,dict(s=.56,y=-.185))]]
        side += fill([(z, r) for (z, _), r in zip(lev, rows)], 11+f)
        P.append(K.xform(K.join(side), rot=(0,0,f)))
    # top board with a few gift boxes and the offer
    P.append(bx((W-.05,.30,.022), (0,0,1.03), 'laminate_dark', .003)); 
    for x, y, r, sc in ((-.42,.01,8,1.0),(-.22,.03,-14,.72)): P.append(K.xform(gift(), (x,y,1.052), (0,0,r), sc))
    P += [K.xform(easel('price_card', .22, .139), (.20,-.03,1.052), (0,0,-6)), K.xform(easel('price_card', .22, .139), (.34,.05,1.052), (0,0,172))]
    return done(P)

def easel(name, w, h):
    """Acrylic card holder, leaning back a little."""
    return K.xform(K.join([bx((w+.012,.004,h+.012), (0,0,0), 'glass_clear', 0, 'bk'), dec(name, w, h, (0,-.0026,h/2+.006)), K.quad(w+.012, h+.012, (0,.0022,h/2+.006), FACE_BACK, 'paper'), bx((w+.012,.05,.004), (0,.02,0), 'glass_clear', 0, 'b')]), rot=(-9,0,0))

def gift(w=.17, d=.17, h=.105):
    """Gift box with a tied ribbon; loops and tails are single curved strips with two faces."""
    P = [bx((w,d,h*.72), (0,0,0), 'paint_cream', .002, 'bt'), bx((w+.006,d+.006,h*.30), (0,0,h*.70), 'paint_cream', .003, 'b')]; t = h+.0007; b = .018
    for r in (0,90):
        P += [K.xform(K.quad(b, w+.006, (0,0,t), FACE_UP, 'velvet_red'), rot=(0,0,r)), K.xform(K.quad(b, h, (0,-(d/2+.0037),h/2), mat='velvet_red'), rot=(0,0,r)), K.xform(K.quad(b, h, (0,-(d/2+.0037),h/2), mat='velvet_red'), rot=(0,0,r+180))]
    def strip(pts, wid):
        a = [[(x,y-wid/2,z),(x,y+wid/2,z)] for x, y, z in pts]; f = loft(a, 'velvet_red', 60, cap0=False, cap1=False, closed=False); return [f, K.xform(_flip(K.copy(f)), (0,0,-.0004))]
    for s, r in ((1,24),(-1,18)):
        loop = [(0,0,.004)]+[(s*(.030-.030*math.cos(q)), 0, .006+.021*math.sin(q)) for q in (math.pi*k/6*.99 for k in range(1,6))]+[(s*.052,0,.004),(s*.02,0,.001),(0,0,.003)]
        P += [K.xform(o, (0,0,t), (0,0,r)) for o in strip(loop, .017)]
        P += [K.xform(o, (0,0,t), (0,0,r+s*62)) for o in strip([(0,0,.005),(s*.02,0,.008),(s*.045,0,.002),(s*.068,0,.003)], .016)]
    P.append(bx((.014,.018,.012), (0,0,t), 'velvet_red', .004, 'b', rot=(0,0,20))); return K.join(P)

def _flip(o): o.data.flip_normals(); return o

CRYSTAL_SPOT = (0., .10, 1.02)                                                   # free place on the top step of the perfume table

@prop('perfume_table', lod=.45, ao=.3)
def perfume_table():
    """Three mirrored steps, 1.30 x .84 at the base, tops at .74 / .88 / 1.02, with 26 flacons. The middle of the top step is left
    empty for crystal 1: CRYSTAL_SPOT = (0, .10, 1.02) in Blender axes, (0, 1.02, -.10) in three.js axes."""
    P = []; steps = ((1.30,.84,.0,.12,.74),(.92,.50,.09,.74,.88),(.50,.24,.13,.88,1.02))          # width, depth, y offset, bottom, top
    for i, (w, d, y, z0, z1) in enumerate(steps):
        y0 = y; t = .012
        n = 3 if i == 0 else 2 if i == 1 else 1; g = .003
        for a, wid, dep in ((0,w,d),(180,w,d),(90,d,w),(-90,d,w)):                 # mirror tiles with open joints
            m = max(1, round(n*wid/w)); tw = wid/m
            for k in range(m): P.append(K.xform(bx((tw-g,.006,z1-z0-t), (-wid/2+(k+.5)*tw,-dep/2+.003,z0), 'chrome', .0022, 'kbt'), (0,y0,0), (0,0,a)))
        P.append(bx((w+.012,d+.012,t), (0,y0,z1-t), 'screen_black', .003, 'b'))
        for a, wid, dep in ((0,w,d),(90,d,w),(-90,d,w)): P.append(K.xform(K.quad(wid-.02, .005, (0,-dep/2-.0008,z1-t-.0035), mat='em_shelf'), (0,y0,0), (0,0,a)))
    P += [bx((1.18,.72,.12), (0,0,0), 'void_black', 0, 'bt')]
    # flacons: loose groups, one design per group, the way an assistant sets them out
    R = random.Random(9); kinds = {k: flacon(k) for k in 'abcdef'}
    def put(k, x, y, z, r=0, s=1.0): P.append(K.copy(kinds[k], (x+R.uniform(-.003,.003),y+R.uniform(-.003,.003),z), (0,0,r+R.uniform(-6,6)), s))
    for k, x, y, r, s in (('a',-.57,-.33,-12,1.1),('a',-.46,-.36,-6,1.0),('a',-.50,-.26,-20,.85),('c',-.27,-.35,-5,1.1),('c',-.16,-.37,2,1),('c',-.20,-.27,6,.8),('d',.12,-.36,4,1.05),('d',.20,-.34,12,1.05),('d',.17,-.27,-9,.85),('b',.41,-.35,10,1.05),('b',.51,-.33,16,1.05),('b',.58,-.25,28,.9),('e',-.58,.05,-60,1),('f',.57,.02,64,1.05),('f',.575,.12,78,.9)): put(k, x, y, .74, r, s)
    for k, x, y, r, s in (('e',-.39,-.09,-14,1.05),('e',-.29,-.10,-4,1),('a',-.08,-.10,3,1.15),('f',.12,-.10,-6,1.1),('f',.20,-.09,8,1),('c',.36,-.08,14,1.1),('d',-.40,.10,-70,1),('b',.40,.09,72,1)): put(k, x, y, .88, r, s)
    for k, x, y, r, s in (('e',-.19,.10,-20,1.1),('b',.185,.09,14,1.1),('a',.10,.19,170,1.0)): put(k, x, y, 1.02, r, s)
    for o in kinds.values(): K.delete(o)
    # blotters in a dish, one used and left on the glass; the name of the house
    P.append(K.lathe([(.030,0),(.034,.004),(.034,.030),(.031,.030),(.031,.006),(0,.006)], 'brass', 14, (.03,-.30,.74)))
    for i in range(7): a = -26+9*i; P += [K.xform(K.quad(.011, .125, (0,0,.0625), (0,0,q), 'paper'), (.03+.0022*(i-3),-.30+.002*(i%3),.747), (R.uniform(-14,6),a*.8,a*.5)) for q in (0,180)]
    P.append(K.xform(K.quad(.011, .125, mat='paper'), (-.02,-.355,.7425), (-90,0,64)))
    P += [K.xform(easel('tester', .10, .053), (.31,-.37,.74), (0,0,7)), K.xform(K.join([bx((.30,.014,.075), (0,0,0), 'screen_black', .002, 'b'), dec('hdr_parfum', .28, .0362, (0,-.0076,.038), emit=True)]), (0,-.02,1.02), (-4,0,0))]
    return done(P)

@prop('cash_desk', lod=.4, ao=.45)
def cash_desk():
    """Till counter 1.80 x .78, customer side to the front: ledge at 1.10, work top at .92. The till is closed."""
    P = []; W = 1.80
    P += [bx((W-.10,.60,.09), (0,.02,0), 'void_black', 0, 'bt'), bx((W,.022,.93), (0,-.28,.09), 'wood_walnut', .003, 'bk')]
    P += [upright(along_x(rounded([(-.29,.09),(-.29,1.064),(-.13,1.064),(-.05,.935),(.385,.935),(.385,.09)][::-1], [0,.01,.04,.04,.01,0], 3), min(s*W/2,s*(W/2-.024)), max(s*W/2,s*(W/2-.024)), 'wood_walnut', bev=.003)) for s in (-1,1)]
    P += [K.quad(.004, .86, (x,-.2914,.53), mat='void_black') for x in (-.30,.30)]+[bx((W+.004,.006,.05), (0,-.293,.10), 'steel', .002, 'bk')]
    P += [bx((W-.05,.67,.030), (0,.065,.89), 'laminate_white', .004, 'lr', seg=2), bx((W-.05,.03,.144), (0,-.235,.92), 'laminate_white', 0, 'lrbt')]
    P += [slab(K.rrect(W+.06,.30,.020,3), .036, 'stone_dark', bev=.005, seg=2)]; K.xform(P[-1], (0,-.27,1.064))
    P.append(bx((W-.06,.012,.010), (0,-.300,1.0535), 'em_shelf', .002, 'kt'))
    # staff side: drawer and open shelves
    P += [bx((.44,.02,.12), (-.42,.392,.75), 'laminate_grey', .003, 'f'), K.lathe([(.011,0),(.011,.006),(.004,.007),(0,.007)], 'chrome', 10, (-.42,.402,.81), (-90,0,0)), K.quad(W-.06, .62, (0,.30,.42), FACE_BACK, 'laminate_dark'), bx((W-.06,.34,.018), (0,.20,.46), 'laminate_dark', .002, 'lrf')]
    # till screen for the assistant, a customer display on its back, keyboard, drawer key, scanner
    scr = K.join([along_y(rounded(rect(.37,.265), .012, 2), -.012, .012, 'plastic_black', bev=.003), dec('pos', .33, .22, (0,.0126,.004), FACE_BACK, True), bx((.05,.03,.16), (0,-.018,-.20), 'plastic_black', .006, 'b'), bx((.20,.17,.014), (0,-.03,-.214), 'plastic_black', .005, 'b')])
    P.append(K.xform(scr, (-.42,.10,1.134), (12,0,-6)))
    P += [bx((.20,.034,.062), (-.42,-.16,1.165), 'plastic_black', .005, rot=(0,0,-3)), K.cyl(.008, .066, (-.42,-.155,1.099), 'chrome', 8), dec('md_head', .17, .042, (-.4215,-.1775,1.196), (0,0,-3), True, (.0,.0,1,1))]
    P += [bx((.36,.135,.018), (-.40,.27,.920), 'plastic_black', .004, 'b', rot=(0,0,-6)), dec('keys', .34, .118, (-.40,.27,.9386), (-90,0,174))]
    # card terminal on a stalk, hand scanner in its cradle, receipt printer with a curl of paper
    pad = K.join([loft([rring(.082,.165,.014,0,2),rring(.086,.170,.016,.010,2),rring(.082,.165,.014,.026,2)], 'plastic_black', cap0=False), dec('pinpad', .070, .1385, (0,.002,.0264), FACE_UP)])
    P += [K.xform(pad, (.22,-.30,1.165), (34,0,5)), K.cyl(.013, .075, (.22,-.285,1.10), 'plastic_black', 10), K.cyl(.05, .008, (.22,-.285,1.10), 'plastic_black', 16, .003)]
    P += [bx((.13,.17,.12), (.05,.22,.92), 'plastic_black', .010, 'b', 2, rot=(0,0,4)), _paper_curl((.05,.20,1.040))]
    P += [bx((.055,.075,.035), (-.12,.12,.92), 'plastic_grey', .006, 'b'), K.xform(loft([rring(.034,.046,.010,0,2),rring(.030,.040,.010,.10,2),rring(.052,.066,.014,.135,2,0,-.014),rring(.046,.052,.014,.162,2,0,-.020)], 'plastic_black', cap0=False), (-.12,.12,.95), (10,0,0))]
    # last temptations and a polite refusal
    P += [K.xform(K.join([bx((.30,.20,.004), (0,0,0), 'glass_clear', 0, 'b'), bx((.30,.004,.05), (0,-.10,0), 'glass_clear', 0, 'b')]+fill([(.004,[('mint',2,.13,dict(up=4,y=-.04))]),(.004,[('mint',2,.13,dict(up=2,y=.05))])], 2)), (.62,-.27,1.10), (0,0,-3))]
    prism = [(-.055,0),(0,.115),(.055,0)]; pr = K.join([along_x([(y,z) for y, z in prism][::-1], -.14, .14, 'glass_clear')]+[dec('till', .268, .116, (0,-.0282,.0578), (-25.6,0,0)), dec('till', .268, .116, (0,.0282,.0578), (-25.6,0,180))]); P.append(K.xform(pr, (-.05,-.31,1.10), (0,0,7)))
    # paper bags on the staff side, a cable, the screwed-on service plate
    P += [bx((.26,.11,.05), (.62,.24,.92), 'cardboard', .002, 'b', rot=(0,0,3)), bx((.26,.11,.012), (.624,.236,.972), 'cardboard', .002, 'b', rot=(0,0,-2)), dec('plate', .066, .042, (W/2+.0006,.20,.30), FACE_R)]
    P.append(K.tube([(.22,-.24,1.104),(.25,-.17,1.10),(.24,-.12,1.02),(.22,.0,.927),(.06,.12,.927)], .003, 'plastic_black', 5, .03, 3))
    return done(P)

def _paper_curl(loc):
    a = [(0,0,0),(0,-.004,.03),(0,-.018,.055),(0,-.040,.066),(0,-.058,.060)]; f = loft([[(-.028,y,z),(.028,y,z)] for _, y, z in a], 'paper', 60, cap0=False, cap1=False, closed=False)
    return K.xform(K.join([f, K.xform(_flip(K.copy(f)), (0,.0005,-.0005))]), loc)

@prop('shutter', lod=.5, ao=.4)
def shutter(width=3.0, gap=1.15, height=3.0):
    """Roller shutter in its frame: clear width 3.00, housing up to 3.00, stopped with its bottom edge 1.15 above the floor.
    Lies in the plane y = 0; the guides are .10 deep. Crouching height 0.95 fits underneath."""
    P = []; box_z = height-.36; ww = width+.02
    for s in (-1,1):                                                              # guide channels, open towards the curtain
        c = [(0,-.05),(.075,-.05),(.075,.05),(0,.05),(0,.014),(.055,.014),(.055,-.014),(0,-.014)]
        P += [K.xform(slab([(s*(x-.012), y) for x, y in c][::s], box_z, 'steel', caps='', bev=0), (s*width/2,0,0)), bx((.085,.108,.006), (s*(width/2+.026),0,0), 'steel_dark', .002, 'b'), K.quad(.01, box_z, (s*(width/2-.0125),0,box_z/2), (0,0,-90*s), 'plastic_black')]
    P += [bx((width+.15,.30,.36), (0,.05,box_z), 'steel', .008, 't', 2), K.quad(width+.13, .003, (0,-.1004,box_z+.18), mat='void_black')]
    P += [K.quad(.003, .34, (x,-.1004,box_z+.18), mat='void_black') for x in (-width/6,width/6)]
    P += [K.lathe([(.0085,0),(.0075,.004),(0,.0045)], 'chrome', 6, (x,-.1,z), (90,0,0)) for x in (-width/2+.10,0,width/2-.10) for z in (box_z+.04,box_z+.32)]
    # the curtain: rolled slats, every one a shallow S with a hinge bead
    p = .077; V = []; F = []; n = math.ceil((box_z+.02-gap-.05)/p); prof = [(0,.0),(-.0075,.007),(-.0085,.030),(-.0045,.055),(.0045,.068),(.004,.077)]; h = ww/2
    for i in range(n):
        for y, z in prof: V += [(-h,y,gap+.05+i*p+z),(h,y,gap+.05+i*p+z)]
    m = len(prof)
    for i in range(n):
        for j in range(m-1): k = (i*m+j)*2; F.append([k,k+1,k+3,k+2])
    P.append(K.from_data(V, F, 'alu', sharp=28)); V = []; F = []; prof = [(.006,.0),(-.0025,.030),(.010,.070)]
    for i in range(n):                                                            # its back is seen by whoever has crawled through
        for y, z in prof: V += [(-h,y,gap+.05+i*p+z),(h,y,gap+.05+i*p+z)]
        k = i*6; F += [[k+2,k+3,k+1,k],[k+4,k+5,k+3,k+2]]
    P.append(K.from_data(V, F, 'alu', sharp=28))
    # bottom rail with its rubber seal, pull handles and lock
    P += [bx((ww,.034,.055), (0,0,gap+.012), 'alu', .003, 'lr'), bx((ww,.020,.014), (0,0,gap), 'plastic_black', .005, 'lrt')]
    P += [K.tube([(x-.07,-.017,gap+.040),(x-.07,-.050,gap+.040),(x+.07,-.050,gap+.040),(x+.07,-.017,gap+.040)], .006, 'chrome', 6, .015, 1) for x in (-.62,.62)]
    P += [bx((.10,.010,.044), (0,-.0215,gap+.018), 'chrome', .003, 'k'), K.lathe([(.011,0),(.011,.006),(.004,.007),(0,.007)], 'brass', 10, (0,-.0265,gap+.040), (90,0,0)), dec('push', .085, .039, (.24,-.0176,gap+.040))]
    P += [bx((.09,.045,.13), (width/2+.0255,-.0725,1.28), 'plastic_grey', .005, 'k'), K.lathe([(.013,0),(.013,.004),(.005,.005),(0,.005)], 'chrome', 10, (width/2+.0255,-.095,1.36), (90,0,0)), K.quad(.012, .012, (width/2+.0255,-.0952,1.315), mat='em_red')]
    return done(P)

@prop('promo_totem', lod=.5, ao=.5)
def promo_totem():
    """Eye-catcher at a shop front: a lit panel, .62 wide and 1.92 high, behind a plinth with a giant dummy of the flacon."""
    P = [bx((.70,.56,.022), (0,0,0), 'steel', .005, 'b'), bx((.62,.11,1.90), (0,.20,.022), 'laminate_dark', .006, 'b', 2)]
    P += [bx((.58,.004,.908), (0,.1440,.976), 'alu', .0015, 'k'), dec('promo', .56, .8867, (0,.1414,1.43), emit=True), dec('promo', .56, .8867, (0,.2556,1.43), FACE_BACK, True)]
    P += [bx((.40,.36,.74), (0,-.06,.022), 'laminate_white', .004, 'b'), bx((.42,.38,.014), (0,-.06,.762), 'screen_black', .003, 'b'), K.quad(.38, .005, (0,-.2407,.756), mat='em_shelf'), dec('hdr_parfum', .32, .0414, (0,-.2404,.60))]
    P.append(K.xform(flacon('a', True), (0,-.07,.776), (0,0,8), 3.05)); return done(P)

@prop('bottle_whisky', lod=1, ao=.12, solid=False)
def bottle_whisky(): return done(spirit('whisky', 12, 360, .005))
@prop('bottle_vodka', lod=1, ao=.12, solid=False)
def bottle_vodka(): return done(spirit('vodka', 12, 360, .005))
@prop('flacon_a', lod=1, ao=.08, solid=False)
def flacon_a(): return done(flacon('a', True))
@prop('flacon_b', lod=1, ao=.08, solid=False)
def flacon_b(): return done(flacon('b', True))
@prop('flacon_c', lod=1, ao=.08, solid=False)
def flacon_c(): return done(flacon('c', True))
@prop('flacon_d', lod=1, ao=.08, solid=False)
def flacon_d(): return done(flacon('e', True))
@prop('carton_gift', lod=1, ao=.12, solid=False)
def carton_gift(): return done(gift())

# ====================================================================================================================
# The Meridian Lounge.
# ====================================================================================================================
def cushion(w, d, t, crown=.02, sag=.0, seg=5, r=.05, seed=0, mat='leather_brown', welt=True, mess=.004):
    """Upholstered pad lying on z = 0: soft sides, a welt round the upper edge, a crowned top that has been sat in."""
    f = lambda inset, z: rring(w-2*inset, d-2*inset, max(.006,r-inset*.5), z, seg)
    rings = [f(.014,.0), f(.0,t*.28), f(-.004,t*.60), f(.004,t-.012), f(.016,t-.002)]
    for q in (.30,.62): i = q*min(w,d)/2; rings.append(f(i, t+crown*(1-(1-q)**2)-sag*q*q))
    o = loft(rings, mat, 60, cap0=False); K.bend_noise(o, mess, 5.0, seed); P = [K.shade(o, 60)]
    if welt: P.append(K.sweep([(.0052*math.cos(a), .0052*math.sin(a)) for a in (0,TAU/3,2*TAU/3)], [Vector(p) for p in f(.0015,t-.007)], mat, closed=True, sharp=80))
    return P

def nails(pts, step, mat='brass', r=.0052, normal=(0,-1,0)):
    """Upholstery nails: small pyramids with smooth normals, which at this size is a dome."""
    pts = [Vector(p) for p in pts]; out = []; carry = step*.5; n = Vector(normal)
    a = Vector((1,0,0)) if abs(n.x) < .9 else Vector((0,0,1)); b = n.cross(a)
    for p, q in zip(pts, pts[1:]):
        L = (q-p).length
        while carry <= L: c = p.lerp(q, carry/L); out.append(K.from_data([c+a*r, c+b*r, c-a*r, c-b*r, c+n*r*.75], [[0,1,4],[1,2,4],[2,3,4],[3,0,4]], mat, sharp=180)); carry += step
        carry -= L
    return out

def _club(seats):
    """Club furniture: rolled arms, a crowned back, loose seat cushions; `seats` 1 or 2."""
    P = []; cw = .54 if seats == 1 else .59; inner = cw*seats/2+.004; L = 'leather_brown'; hw = inner+.145
    # rolled arms: the outline in (x,z) of the right-hand arm, lofted from a pillowy front to the back
    arm = [(.0,.10),(.0,.40),(-.006,.465),(-.004,.515),(.018,.562),(.052,.590),(.090,.596),(.126,.583),(.150,.552),(.156,.512),(.146,.472),(.130,.440),(.126,.26),(.126,.075),(.06,.075)]
    cx, cz = .070, .33
    for s in (-1,1):
        def ring(y, k): return [(s*(inner+cx+(x-cx)*k), y, cz+(z-cz)*(1-(1-k)*.55)) for x, z in arm][::s]
        P.append(loft([ring(-.425,.80), ring(-.4225,.93), ring(-.408,.992), ring(-.385,1), ring(-.10,1.0), ring(.24,.985)], L, 50, cap1=False))
        P += nails([(s*(inner+cx+(x-cx)*.88), -.4245, cz+(z-cz)*(1-.12*.55)) for x, z in arm[1:13]], .034)
    # back: a (y,z) section lofted across, crowned in the middle, its ends drawn in so that the corners are soft
    sec = [(.415,.075),(.415,.40),(.410,.64),(.402,.715),(.378,.760),(.335,.776),(.292,.763),(.262,.725),(.250,.66),(.215,.52),(.165,.36),(.165,.075)]; cy = .335
    ends = [(-1,.70),(-.988,.88),(-.962,.965),(-.90,1)]; mid = [(-.5,1),(0,1)] if seats == 1 else [(-.62,1),(-.31,1),(0,1)]; X = ends+mid; X += [(-q,k) for q, k in X[-2::-1]]; rows = []
    for q, k in X:
        lift = .034*(1-q*q); rows.append([(q*(hw-.010), cy+(y-cy)*(1-(1-k)*.55) if z > .1 else y, z if z < .3 else .30+(z-.30)*(1-(1-k)*.12)+lift*min(1,(z-.3)/.3)) for y, z in sec])
    P.append(loft(rows, L, 50))
    # loose cushions: the seat dished by years of use, the back pad leaning on the frame
    for i in range(seats):
        x = (i-(seats-1)/2)*cw; j = 3 if i else -2
        P += [K.xform(o, (x+.002*j,-.115,.285), (1.5,0,.5*j)) for o in cushion(cw-.006, .575, .140, .016, .030, 4, .045, 3+i)]
        P += [K.xform(o, (x,.196+.195*math.cos(math.radians(75)),.398+.195*math.sin(math.radians(75))), (75,0,-.7*j)) for o in cushion(cw-.02, .390, .110, .034, 0, 3, .075, 8+i)]
    # front rail and feet
    P.append(K.xform(slab(rounded([(-.39,.075),(-.30,.075),(-.30,.283),(-.37,.283),(-.39,.262)][::-1], [0,0,0,.02,.02], 3), 2*inner+.02, L, caps='', sharp=60), (-inner-.01,0,0), (90,0,90)))
    P += nails([(-inner,-.3905,.092),(inner,-.3905,.092)], .034)
    P += [upright(K.lathe([(.017,0),(.026,.020),(.028,.050),(.024,.078)], 'wood_walnut', 9, (sx*(hw-.055),y,0))) for sx in (-1,1) for y in (-.345,.345)]
    return done(P)

@prop('armchair_club', lod=.4, ao=.45)
def armchair_club():
    """Club chair in worn brown leather, .85 x .84 x .81. Seat centre (0,-.12,.43), sitter faces -Y."""
    return _club(1)

@prop('sofa_two', lod=.4, ao=.45)
def sofa_two():
    """The two-seat version, 1.49 wide. Seats at x = -.295 and +.295, y = -.12, z = .43."""
    return _club(2)

@prop('side_table', lod=.5, ao=.35)
def side_table():
    """Round occasional table: walnut top .52 across at .52, brass edge, turned stem, three legs."""
    P = [K.lathe([(0,.498),(.252,.503)], 'wood_walnut', 28), K.lathe([(.252,.502),(.2605,.506),(.2600,.519),(.252,.5212)], 'brass', 28), K.lathe([(.252,.5205),(0,.5205)], 'wood_walnut', 28)]
    uv = P[2].data.uv_layers.active.data                                        # one continuous veneer over the top instead of a radial pattern
    for l in P[2].data.loops: c = P[2].data.vertices[l.vertex_index].co; uv[l.index].uv = (c.x, c.y)
    P.append(upright(K.lathe([(.024,.10),(.036,.122),(.018,.175),(.0155,.33),(.021,.42),(.075,.498)], 'wood_walnut', 10, sharp=60)))
    for a in (90,210,330): P.append(K.xform(K.sweep([(.013,.008),(.009,-.010),(-.013,-.008),(-.009,.010)][::-1], [(.018,0,.135),(.085,0,.130),(.140,0,.102),(.185,0,.055),(.214,0,.014),(.236,0,.010)], 'wood_walnut', sharp=50), rot=(0,0,a)))
    return done(P)

@prop('tumbler', lod=1, ao=.1, solid=False)
def tumbler():
    """Whisky glass somebody left: heavy foot, a finger of whisky and melted ice, on a paper coaster."""
    P = [bx((.092,.092,.0015), (0,0,0), 'paper', 0, 'b', rot=(0,0,17)), K.lathe([(.033,.0015),(.035,.004),(.036,.016)], 'glass_clear', 14), K.lathe([(.036,.016),(.0372,.034)], 'glass_amber', 14), K.lathe([(.0372,.034),(.041,.088),(.0395,.0885),(.0355,.036)], 'glass_clear', 14), K.lathe([(.0358,.0335),(0,.0335)], 'glass_amber', 14)]
    P.append(bx((.020,.018,.014), (.008,-.006,.0265), 'glass_clear', .005, 'b', rot=(8,14,30))); return done(P)

def lampshade(r0, r1, h, z, seg=24, pleat=False):
    """Fabric shade lit by the bulb inside it: the linen is self-lit artwork, brightest level with the bulb. The core is em_warm."""
    u0, v0, u1, v1 = art('shade'); P = []; n = seg
    def skin(ra, rb, za, zb, inside):
        V = []; F = []; T = []
        for i in range(n+1): a = TAU*i/n; V += [(ra*math.cos(a),ra*math.sin(a),za),(rb*math.cos(a),rb*math.sin(a),zb)]
        for i in range(n):
            a, b = (u0,u1) if i%2 == 0 else (u1,u0); f = [2*i,2*i+2,2*i+3,2*i+1]; t = [(a,v0),(b,v0),(b,v1),(a,v1)]; F.append(f[::-1] if inside else f); T.append(t[::-1] if inside else t)
        return K.weld(K.from_data(V, F, 'decal_emit', T, sharp=80))
    P += [skin(r0,r1,z,z+h,False), skin(r0-.002,r1-.002,z+.001,z+h-.001,True)]
    for r, zz, s in ((r0,z,-1),(r1,z+h,1)):                                       # bound edges: outside face and the rim one can see
        e = [(r+.0014,zz-.005),(r+.0014,zz+.005),(r-.0035,zz+.0052)] if s > 0 else [(r-.0035,zz-.0052),(r+.0014,zz-.005),(r+.0014,zz+.005)]; P.append(K.lathe(e, 'fabric_tan', n, sharp=60))
    P += [K.tube([(0,0,z+h-.012),(r1*math.cos(a)-.0,r1*math.sin(a),z+h-.006)], .0016, 'brass', 4, caps=False) for a in (0,TAU/3,2*TAU/3)]
    P.append(K.lathe([(0,-.044),(.021,-.032),(.028,-.006),(.012,.046)], 'em_warm', 8, (0,0,z+h*.50), sharp=80)); P.append(K.lathe([(.0135,0),(.0135,.05)], 'brass', 8, (0,0,z+h*.50+.044)))
    return P

@prop('lamp_floor', lod=.5, ao=.35)
def lamp_floor():
    """Standard lamp, 1.62 m, lit. Bulb centre at z = 1.45: put the warm light there."""
    P = [K.lathe([(.150,0),(.153,.007),(.146,.016),(.030,.032),(.0105,.062)], 'brass', 26), K.lathe([(.0105,.060),(.0105,1.22)], 'brass', 9), K.lathe([(.0105,.80),(.016,.806),(.016,.835),(.0105,.841)], 'brass', 9), K.lathe([(.0105,1.215),(.020,1.225),(.020,1.262),(.0055,1.284),(.0055,1.61),(.010,1.614),(0,1.632)], 'brass', 9)]
    P += lampshade(.215, .150, .290, 1.305, 26)
    P += [K.tube([(.055,0,1.40),(.0575,.001,1.235)], .0012, 'brass', 3, caps=False), K.lathe([(0,0),(.0055,.004),(.0045,.014),(0,.018)], 'brass', 6, (.0575,.001,1.218))]
    P.append(K.tube([(.02,.148,.012),(.03,.20,.005),(.09,.30,.0045),(.10,.40,.0045),(.06,.50,.0045)], .0035, 'fabric_black', 4)); return done(P)

@prop('lamp_table', lod=.5, ao=.25)
def lamp_table():
    """Table lamp, .54 m, dark ceramic foot, lit. Bulb centre at z = .415."""
    P = [K.lathe([(.062,0),(.063,.012),(.052,.0145)], 'brass', 18), K.lathe([(.056,.014),(.071,.040),(.081,.074),(.0820,.106),(.071,.140),(.046,.170),(.019,.206)], 'ceramic_dark', 18, sharp=70), K.lathe([(.020,.203),(.020,.212),(.0055,.226),(.0055,.545),(.010,.549),(0,.563)], 'brass', 8)]
    P += lampshade(.165, .110, .205, .3125, 20)
    P.append(K.tube([(.0,.060,.012),(.01,.085,.004),(.05,.13,.0035)], .003, 'fabric_black', 4)); return done(P)

def tap(x):
    """One beer tap of the counter's brass column."""
    return [K.tube([(x,-.03,1.42),(x,-.085,1.415),(x,-.098,1.352)], .0085, 'brass', 6, .02, 2), K.lathe([(.007,0),(.013,.070),(.012,.098),(0,.106)], 'laminate_dark', 8, (x,-.052,1.428), (14,0,0))]

@prop('bar_counter', lod=.4, ao=.5)
def bar_counter(length=5.0):
    """Lounge bar, 5.00 m: dark stone top at 1.10, panelled walnut front, a warm line of light under the overhang, brass foot rail.
    Guests stand on the front side (put bar stools at y = -.66); the bartender works behind it at a steel bench .90 high.
    Reaches from y = -.47 (foot rail) to y = +.45."""
    P = []; a = length/2; n = round(length/.625); bw = (length-.09)/n; f = -.24; bk = .43
    # stone in 1.25 m lengths, so that the light can vary along it
    m = round(length/1.25); xs = [-a-.03]+[-a+length*i/m for i in range(1,m)]+[a+.03]
    P.append(loft([[(x,y,z) for y, z in rounded([(-.36,1.062),(.10,1.062),(.10,1.100),(-.36,1.100)], [.012,0,.006,.014], 3)] for x in xs], 'stone_dark', 25))
    P += [K.quad(.0022, .455, (-a+length*i/m,-.13,1.1004), FACE_UP, 'void_black') for i in range(1,m)]
    # front: a dark back panel, stiles and rails, raised fields with a brass bead
    P.append(bx((length,.018,.90), (0,f+.018,.12), 'wood_walnut', 0, 'kbtlr'))
    P += [upright(bx((.085,.018,.93), (-a+.045+bw*i,f+.001,.115), 'wood_walnut', .003, 'kb')) for i in range(n+1)]
    for z, h in ((.115,.115),(.945,.10)): P += [bx((bw-.085,.016,h), (-a+.045+bw*(i+.5),f+.002,z), 'wood_walnut', .003, 'klr') for i in range(n)]
    for i in range(n):
        c = -a+.045+bw*(i+.5); w, h, zc = bw-.085, .715, .5875; o = lambda k, y: [(c-w/2+k,y,zc-h/2+k),(c+w/2-k,y,zc-h/2+k),(c+w/2-k,y,zc+h/2-k),(c-w/2+k,y,zc+h/2-k)]
        P.append(upright(loft([o(.012,f+.0085),o(.045,f-.001),o(.048,f-.001)], 'wood_walnut', 15, cap0=False)))
        P.append(loft([o(.0,f+.0088),o(.0045,f+.0072)], 'brass', 15, cap0=False, cap1=False))
    P += [bx((length,.03,.115), (0,f+.06,0), 'laminate_dark', 0, 'kbtlr'), bx((length-.02,.012,.010), (0,-.305,1.052), 'em_warm', .002, 'kt'), bx((length,.10,.022), (0,-.265,1.040), 'wood_walnut', .003, 'kt')]
    side = [(-.235,.02),(-.235,1.062),(.095,1.062),(.095,.935),(bk,.935),(bk,.02)]
    P += [upright(along_x(side[::-1], min(s*a,s*(a-.022)), max(s*a,s*(a-.022)), 'wood_walnut', bev=.003)) for s in (-1,1)]
    # brass foot rail on cast brackets
    y = f-.20; P.append(K.tube([(-a+.02,f-.01,.205),(-a+.02,y,.205)]+[(-a+length*i/m,y,.205) for i in range(1,m)]+[(a-.02,y,.205),(a-.02,f-.01,.205)], .021, 'brass', 9, .06, 2, caps=False))
    P += [K.lathe([(.036,0),(.036,.006),(.021,.012)], 'brass', 10, (s*(a-.02),f+.002,.205), (90,0,0)) for s in (-1,1)]
    for i in range(1,n,2):
        x = -a+.045+bw*i; P += [K.tube([(x,f-.004,.30),(x,y+.05,.262),(x,y,.226)], .0095, 'brass', 6, .05, 2, caps=False), K.lathe([(.030,0),(.030,.005),(.014,.012)], 'brass', 10, (x,f-.008,.30), (90,0,0)), K.xform(K.lathe([(.0265,-.02),(.0265,.02)], 'brass', 12), (x,y,.205), (0,90,0))]
    P += _bar_station(a, bk)
    # column with three taps on a drip tray, a wine bucket nobody finished, menus, coasters
    x = -1.05; P += [K.lathe([(.045,1.10),(.045,1.108),(.030,1.118),(.027,1.16),(.027,1.385)], 'brass', 14, (x,.02,0)), K.xform(K.lathe([(0,-.17),(.034,-.165),(.036,-.15),(.036,.15),(.034,.165),(0,.17)], 'brass', 12, sharp=60), (x,.02,1.418), (0,90,0))]
    for dx in (-.105,0,.105): P += [K.xform(o, (x,.02,0)) for o in tap(dx)]
    P += [bx((.36,.16,.012), (x,-.11,1.1005), 'steel', .004, 'b'), K.quad(.33, .13, (x,-.11,1.1130), FACE_UP, 'perforated')]
    b = (.95,-.12,1.10); P += [K.lathe([(.075,0),(.078,.006),(.094,.17),(.103,.186),(.101,.194),(.092,.188),(.075,.02),(0,.018)], 'steel', 14, b, sharp=50), K.xform(spirit('wine', 8, 360, .005), (b[0]+.018,b[1]-.004,b[2]+.02), (8,14,20))]
    R = random.Random(4); P += [bx((.036,.034,.030), (b[0]+.055*math.cos(q),b[1]+.055*math.sin(q),b[2]+.140+.012*(i%3)), 'glass_clear', 0, 'b', rot=(R.uniform(-25,25),R.uniform(-25,25),R.uniform(0,90))) for i, q in enumerate((.9,1.9,2.8,3.7,4.6,5.5))]
    for x, r in ((-1.75,14),(.15,-9),(1.95,6)): P.append(K.xform(K.join([bx((.085,.0025,.128), (0,0,0), 'paper', 0, 'bf'), dec('menu', .085, .1275, (0,-.0014,.0638)), bx((.05,.03,.012), (0,0,0), 'wood_walnut', .003, 'b')]), (x,-.17,1.1003), (-7,0,r)))
    P += [K.lathe([(.047,0),(.047,.020),(0,.020)], 'paper', 12, (.42,-.12,1.1003)), K.lathe([(.047,0),(.047,.0014),(0,.0014)], 'paper', 12, (.50,-.20,1.1003))]
    return done(P)

def _bar_station(a, bk):
    """The bartender's side: steel bench with a sink, a lit bottle cooler, racks of glasses, a speed rail."""
    P = []; w = 2*a-.05; top = .90; yc = (.075+bk+.02)/2; d = bk+.02-.075
    hol = [[(x-bw/2,yc-.13),(x+bw/2,yc-.13),(x+bw/2,yc+.13),(x-bw/2,yc+.13)] for x, bw in ((-1.62,.40),(-1.18,.40))]
    P += [K.xform(slab(rect(w,d,0,yc), .022, 'steel', bev=.003, holes=hol, caps='t'), (0,0,top-.022)), bx((w,.012,.165), (0,.096,top-.002), 'steel', .003, 'bt')]
    for h in hol:
        x0, x1, y0, y1 = h[0][0], h[1][0], h[0][1], h[2][1]; r = lambda k, z: [(x0+k,y0+k,z),(x1-k,y0+k,z),(x1-k,y1-k,z),(x0+k,y1-k,z)]
        P += [loft([r(0,top),r(.004,top-.01),r(.018,top-.17)], 'steel', 20, cap0=False, cap1=False), K.quad(x1-x0-.03, y1-y0-.03, ((x0+x1)/2,yc,top-.169), FACE_UP, 'steel'), K.quad(.05, .05, ((x0+x1)/2,yc,top-.168), (-90,0,45), 'void_black')]
    P += [K.tube([(-1.40,.125,top),(-1.40,.125,1.20),(-1.40,.29,1.20),(-1.40,.29,1.13)], .010, 'chrome', 6, .06, 3, caps=False), K.lathe([(.022,0),(.022,.03),(.014,.036)], 'chrome', 8, (-1.40,.125,top)), K.tube([(-1.38,.125,top+.02),(-1.32,.13,top+.045)], .005, 'chrome', 5)]
    # carcass behind: doors under the sink, an open cooler, shelves with racks of glasses
    y = bk-.02; P += [bx((w,.05,.09), (0,bk-.09,0), 'void_black', 0, 'fbtlr'), K.quad(w, .79, (0,.10,.485), FACE_BACK, 'laminate_dark'), bx((w,.30,.02), (0,y-.15,.09), 'laminate_dark', .002, 'fblr')]
    for i in range(3): x = -2.10+.62*i; P += [bx((.614,.02,.74), (x,y-.01,.13), 'steel', .003, 'fb'), K.tube([(x+.22,y,.80),(x+.22,y+.03,.80),(x+.08,y+.03,.80),(x+.08,y,.80)], .005, 'chrome', 5)]
    x0, x1 = -.53, .75; c = (x0+x1)/2; cw = x1-x0                                  # cooler
    P += [bx((.03,.30,.79), (q,y-.15,.10), 'plastic_black', .003, 'fbt') for q in (x0,c,x1)]+[bx((cw,.30,.06), (c,y-.15,.815), 'plastic_black', .003, 'flrt'), K.quad(cw, .66, (c,.106,.47), FACE_BACK, 'laminate_white'), bx((cw-.08,.012,.010), (c,y-.05,.806), 'em_white', .002, 'ft')]
    for z in (.135,.47): P.append(K.quad(cw, .26, (c,y-.15,z), FACE_UP, 'perforated'))
    for z, row in ((.135,[('wine',4,.125),('gap',1,.03),('wine',4,.125)]),(.47,[('vodka',3,.12),('gap',1,.24),('malt',4,.120)])): P += [K.xform(o, (c,y-.08,0), (0,0,180)) for o in fill([(z,row)], 31, 0, 4)]
    P.append(dec('till', .07, .03, (c+.22,y+.0008,.845), FACE_BACK, part=(.05,.3,.95,.7)))
    for z in (.44,.70): P.append(bx((1.66,.28,.016), (1.625,y-.15,z), 'steel', .002, 'flr'))   # shelves: tumblers, stems upside down
    # glasses stand upside down, so their closed ends are what one sees
    R = random.Random(8); g = K.lathe([(.035,0),(.029,.086),(0,.088)], 'glass_clear', 7); g2 = K.lathe([(.034,0),(.040,.045),(.004,.100),(.004,.150),(.032,.157),(0,.158)], 'glass_clear', 5)
    P += many(g, [(.88+.082*i+R.uniform(-.004,.004), y-.06-.085*(i%2), .457) for i in range(18) if i not in (1,5,6,9,10,13,14,17)]); P += many(g2, [(.90+.105*i, y-.07-.09*(i%2), .717) for i in range(14) if i not in (1,2,4,8,9,12,13)])
    P += [bx((1.05,.085,.010), (-.02,bk+.045,.52), 'steel', 0, 'f'), bx((1.05,.004,.055), (-.02,bk+.087,.52), 'steel', 0, 'b')]+[bx((.004,.085,.075), (-.02+q*.525,bk+.045,.52), 'steel', 0, 'b') for q in (-1,1)]
    P += [K.xform(o, (-.02,bk+.044,.530), (0,0,180)) for o in fill([(0,[('gin',2,.10),('rum',1,.10),('gap',1,.12),('whisky',2,.098),('gap',1,.10),('vodka',1,.10)])], 7, 0, 4)]
    return P

@prop('bar_back', lod=.4, ao=.4)
def bar_back(length=4.0):
    """Back bar, 4.00 wide, 2.46 high, .46 deep: walnut cupboards under a stone top at .92, three lit glass shelves before a mirror.
    Wall in the plane y = +.23. The dimmer row of bottles is the mirror picture, which the engine cannot draw by itself."""
    P = []; a = length/2; b = .23; n = round(length/.5); dw = length/n
    P += [bx((length-.06,.40,.08), (0,.01,0), 'void_black', 0, 'bt'), bx((length,.42,.80), (0,.02,.08), 'wood_walnut', .003, 'bk'), bx((length+.04,.46,.035), (0,0,.88), 'stone_dark', .005, 'k', 2)]
    for i in range(n):
        x = -a+dw*(i+.5); w, h, zc = dw-.012, .776, .48; y = -.19; o = lambda k, yy: [(x-w/2+k,yy,zc-h/2+k),(x+w/2-k,yy,zc-h/2+k),(x+w/2-k,yy,zc+h/2-k),(x-w/2+k,yy,zc+h/2-k)]
        P.append(upright(loft([o(0,y+.001),o(.002,y-.016),o(.060,y-.016),o(.068,y-.008),o(.078,y-.008)], 'wood_walnut', 15, cap0=False))); s = 1 if i%2 else -1
        P.append(K.tube([(x-s*(w/2-.03),y-.014,.74),(x-s*(w/2-.03),y-.034,.733),(x-s*(w/2-.03),y-.034,.637),(x-s*(w/2-.03),y-.014,.63)], .005, 'brass', 5, caps=False))
    # frame: pilasters, cornice with a light trough, mirror tiles
    px = [-a+.05,-a/3,a/3,a-.05]
    for x in px: P += [upright(bx((.10,.12,1.32), (x,b-.06,.915), 'wood_walnut', .004, 'bk')), bx((.030,.006,1.20), (x,b-.122,.975), 'brass', .002, 'k')]
    P += [upright(along_x(rounded([(b,2.235),(b-.13,2.235),(b-.13,2.30),(b-.17,2.34),(b-.19,2.40),(b-.21,2.46),(b,2.46)][::-1], [0,0,.03,.02,.01,.003,0], 2), -a-.03, a+.03, 'wood_walnut', bev=0)), bx((length-.2,.008,.02), (0,b-.128,2.2150), 'em_warm', .002, 'kt')]
    P.append(K.quad(length-.08, 1.30, (0,b-.006,1.57), mat='chrome')); P += [K.quad(.0025, 1.30, (x,b-.0066,1.57), mat='void_black') for x in (-a*.66,0,a*.66)]
    lev = (.916,1.330,1.745); bays = list(zip(px, px[1:]))
    for i, z in enumerate(lev):
        for x0, x1 in bays:
            c, w = (x0+x1)/2, x1-x0-.104
            if i: P += [bx((w,.20,.010), (c,b-.115,z-.010), 'glass_clear', .002, 'lrk'), bx((w,.006,.0105), (c,b-.219,z-.0102), 'em_shelf', .0015, 'k')]
            else: P.append(K.quad(w, .010, (c,b-.007,z+.006), mat='em_shelf'))
    d = dict(y=b-.115); far = dict(y=b-.030, s=.94)
    rows = {0:[[('cognac',2,.170,d),('gap',1,.05),('malt',3,.106,d),('gin',3,.100,d)],[('whisky',5,.094,d),('gap',1,.094),('rum',4,.096,d)],[('wine',4,.092,d),('gap',1,.06),('malt',2,.106,d),('cognac',2,.168,d)]],
            1:[[('gin',4,.098,d),('gap',1,.05),('rum',4,.094,d)],[('malt',3,.104,d),('cognac',2,.170,d),('malt',2,.104,d)],[('vodka',5,.086,d),('gap',1,.086),('whisky',4,.090,d)]],
            2:[[('vodka',4,.088,d),('gap',1,.04),('wine',4,.092,d)],[('rum',3,.096,d),('gin',2,.100,d),('gap',1,.10),('whisky',3,.092,d)],[('gin',3,.100,d),('gap',1,.05),('rum',4,.092,d)]]}
    for i, z in enumerate(lev):
        for k, (x0, x1) in enumerate(bays):
            for r in (fill([(z, rows[i][k])], 20+i*3+k, seg=4), fill([(z+.002, [('behind',6,.168,far)])], 40+i*3+k)): P += [K.xform(o, ((x0+x1)/2,0,0)) for o in r]
    return done(P)

@prop('bar_stool', lod=.5, ao=.4)
def bar_stool():
    """Fixed-height stool: brass-trimmed foot, padded seat at .76 with a low back. Sitter faces -Y."""
    P = [K.lathe([(.207,0),(.209,.008),(.200,.014),(.060,.030),(.0265,.060)], 'chrome', 21), K.lathe([(.0265,.055),(.0265,.40),(.019,.402),(.019,.665)], 'chrome', 10), K.lathe([(.019,.655),(.13,.690)], 'plastic_black', 14)]
    pts = [(.150*math.cos(q),.150*math.sin(q)-.02,.30) for q in (math.radians(200+140*i/8) for i in range(9))]; P += [K.tube(pts, .0095, 'chrome', 6), K.tube([(0,-.02,.33),(0,-.168,.30)], .008, 'chrome', 6, caps=False)]
    P += [K.lathe([(.12,.690),(.190,.699),(.201,.728),(.188,.759),(.150,.769),(0,.759)], 'leather_red', 22, sharp=70), K.lathe([(.196,.701),(.2045,.705),(.2045,.714),(.199,.718)], 'chrome', 21)]
    q = [math.radians(18+144*i/10) for i in range(11)]; sec = [(.176,.798),(.170,.85),(.173,.928),(.187,.945),(.201,.926),(.204,.85),(.190,.788)]
    ease = lambda i: (.55,.90,1,1,1,1)[min(i,10-i)]                                # the pad thins out towards its ends
    P.append(loft([[((.187+(r-.187)*ease(i))*math.cos(t),(.187+(r-.187)*ease(i))*math.sin(t)*1.02,.868+(z-.868)*(.4+.6*ease(i))) for r, z in sec] for i, t in enumerate(q)], 'leather_red', 60))
    P += [K.tube([(x,.128,.70),(x*1.02,.170,.725),(x*1.02,.187,.82)], .0085, 'chrome', 6, caps=False) for x in (-.10,.10)]
    return done(P)

@prop('rug_round', lod=1, ao=.2, solid=False)
def rug_round():
    """Round rug 2.60 m across and 9 mm thick, a claret field between tan and navy bands."""
    n = 28; P = [K.lathe([(1.300,0),(1.262,.009)], 'fabric_tan', n), K.lathe([(1.262,.009),(1.10,.009)], 'fabric_navy', n), K.lathe([(1.10,.009),(1.06,.009)], 'fabric_tan', n), K.lathe([(1.06,.009),(0,.009)], 'velvet_red', n)]
    for o in P[1:]:
        uv = o.data.uv_layers.active.data
        for l in o.data.loops: c = o.data.vertices[l.vertex_index].co; uv[l.index].uv = (c.x, c.y)
    return done(P)

# --------------------------------------------------------------------------------------------------------------------
# The piano. The pianist sits at -Y and looks towards +Y; bass at -X. The lid is hinged on the straight bass side and open.
# --------------------------------------------------------------------------------------------------------------------
_CASE = [(.74,-.50),(.74,-.40),(.74,-.30),(.738,-.21),(.715,-.09),(.655,.03),(.565,.13),(.46,.215),(.36,.305),(.28,.41),(.222,.52),(.160,.63),(.072,.72),(-.045,.778),(-.18,.80),(-.32,.80),
         (-.46,.80),(-.60,.788),(-.69,.742),(-.733,.665),(-.74,.56),(-.74,.35),(-.74,.10),(-.74,-.15),(-.74,-.33),(-.74,-.50)]
KEY_TOP, KEY_FRONT, KEY_PITCH, KEY_LEVER = .742, -.760, .0235, .245               # height and front edge of the white keys; pitch; front edge to pivot
LID_ANGLE = 38.0                                                                  # degrees; hinge line x = -.748, z = .984

def _smooth(P, k):
    """Catmull-Rom through P; long straight stretches keep their points, curved ones get k steps."""
    P = [Vector(p) for p in P]; out = []
    for i in range(len(P)-1):
        a, b, c, d = P[max(i-1,0)], P[i], P[i+1], P[min(i+2,len(P)-1)]; straight = abs((c-b).normalized().dot((b-a).normalized() if a != b else (c-b).normalized()))+abs((c-b).normalized().dot((d-c).normalized() if d != c else (c-b).normalized())) > 1.9999
        for j in range(1 if straight else k): t = j/k if not straight else 0; out.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    return out+[P[-1]]

def _case(offset=0., k=3):
    """Outline of the case seen from above, moved outwards by `offset`, treble front corner to bass front corner."""
    S = _smooth(_CASE, k); out = []
    for i, p in enumerate(S): t = (S[min(i+1,len(S)-1)]-S[max(i-1,0)]).normalized(); out.append((p.x+t.y*offset, p.y-t.x*offset))
    return out

def rim(section, mat, k=3, closed=False, sharp=40):
    """Sweep a (outward offset, height) section round the case."""
    R = {}; ring = lambda o: R.setdefault(o, _case(o, k)); n = len(ring(0.)); sec = section[::-1]
    return loft([[(*ring(o)[i], z) for o, z in sec] for i in range(n)], mat, sharp, closed=closed, cap0=closed, cap1=closed)

def _far(p, d, line):
    """Where the ray p + t d meets the polyline."""
    best = 9.
    for a, b in zip(line, line[1:]):
        e = (b[0]-a[0], b[1]-a[1]); D = d[0]*-e[1]+e[0]*d[1]
        if abs(D) < 1e-9: continue
        q = (a[0]-p[0], a[1]-p[1]); t = (q[0]*-e[1]+e[0]*q[1])/D; u = (d[0]*q[1]-d[1]*q[0])/D
        if t > .05 and -1e-6 <= u <= 1+1e-6: best = min(best, t)
    if best > 8: raise ValueError(f'the ray from {p} leaves the case')
    return (p[0]+d[0]*best, p[1]+d[1]*best)

def _ribbon(a, b, w, z0, z1, mat):
    """One string: a flat strip that faces up."""
    t = Vector((b[0]-a[0], b[1]-a[1])).normalized()*w/2; return K.from_data([(a[0]+t.y,a[1]-t.x,z0),(b[0]+t.y,b[1]-t.x,z1),(b[0]-t.y,b[1]+t.x,z1),(a[0]-t.y,a[1]+t.x,z0)], [[0,1,2,3]], mat, smooth=False)

@prop('piano_grand', lod=.4, ao=.45)
def piano_grand():
    """Black lacquer baby grand, 1.50 wide and 1.60 long, rim at .98, the lid open on its long stick. Keys: `piano_keys` on the same origin."""
    P = []; lac, gold = 'screen_black', 'brass'
    # --- case: bent rim, cheeks that sweep down to the keyboard, key bed
    P.append(rim([(-.036,.690),(-.003,.690),(0,.694),(0,.970),(-.004,.979),(-.012,.982),(-.026,.982),(-.034,.978),(-.036,.970)], lac, closed=True, sharp=50))
    cheek = [(-.50,.625),(-.50,.982),(-.555,.980),(-.592,.962),(-.615,.928),(-.636,.888),(-.664,.858),(-.705,.846),(-.755,.842),(-.785,.832),(-.798,.810),(-.80,.625)]
    P += [K.xform(slab(cheek, .036, lac, bev=.003), (x,0,0), (90,0,90)) for x in (-.74,.704)]
    P += [bx((1.408,.31,.045), (0,-.645,.625), lac, .003, 'lr'), bx((1.408,.022,.064), (0,-.785,.668), lac, .004, 'lrb', 2)]
    P += [bx((.090,.172,.105), (s*.659,-.686,.668), lac, .005, 'bk', 2) for s in (-1,1)]
    # fallboard with the maker's name; a line of red felt where it meets the keys
    fall = [(-.500,.952),(-.538,.950),(-.556,.936),(-.566,.905),(-.576,.850),(-.588,.800),(-.600,.768),(-.601,.752)]
    P.append(loft([[(x,y,z) for y, z in fall[::-1]] for x in (-.704,-.35,0,.35,.704)][::-1], lac, 60, cap0=False, cap1=False, closed=False))
    P += [dec('piano_name', .230, .0366, (0,-.5742,.876), (-10.5,0,0)), K.quad(1.23, .010, (0,-.6035,KEY_TOP+.0035), FACE_UP, 'velvet_red'), K.quad(1.408, .10, (0,-.592,.70), mat='void_black')]
    # --- music desk on its slide, with the page somebody left there
    P += [bx((1.404,.205,.014), (0,-.400,.958), lac, .003, 'lrb')]
    desk = K.join([slab(rounded([(-.43,0),(.43,0),(.43,.16),(.34,.215),(.14,.235),(-.14,.235),(-.34,.215),(-.43,.16)], [.01,.01,.03,.08,.08,.08,.08,.03], 3), .011, lac, bev=.002, caps='tb'), bx((.80,.012,.020), (0,.004,.011), lac, .003, 'b')])
    P.append(K.xform(desk, (0,-.405,.974), (74,0,0)))
    pages = loft([[(x,q,h*.300) for x, q in ((-.215,.000),(-.12,.006),(-.012,.002),(0,-.004),(.012,.002),(.12,.007),(.215,.001))] for h in (0,1)][::-1], 'paper', 60, cap0=False, cap1=False, closed=False)
    u0, v0, u1, v1 = art('score'); uv = pages.data.uv_layers.active.data; K.set_mat(pages, 'decal')
    for l in pages.data.loops: c = pages.data.vertices[l.vertex_index].co; uv[l.index].uv = (u0+(u1-u0)*(c.x+.215)/.43, v0+(v1-v0)*c.z/.300)
    if pages.data.polygons[0].normal.y > 0: _flip(pages)
    back = K.set_mat(_flip(K.copy(pages, (0,.0006,0))), 'paper'); K.uv_box(back); P += [K.xform(o, (-.02,-.427,.990), (-16,0,1.2)) for o in (pages, back)]
    # --- inside: soundboard, iron frame, strings, dampers
    inn = [p for p in _case(-.030, 2) if p[1] > -.36]; inn = [(.71,-.36)]+inn+[(-.71,-.36)]
    P += [K.from_data([(x,y,.846) for x, y in inn], [list(range(len(inn)))], 'wood_oak', [[(y,x) for x, y in inn]], smooth=False), K.from_data([(x,y,.700) for x, y in inn], [list(range(len(inn)))[::-1]], 'wood_oak', [[(y,x) for x, y in inn][::-1]], smooth=False)]
    P += [bx((w,.07,.075), (x,y,.627+.005), 'wood_walnut', .004, 't') for x, y, w in ((0,-.30,1.40),(-.10,.08,1.20),(-.29,.45,.90))]
    P.append(rim([(-.034,.880),(-.050,.898),(-.094,.900),(-.106,.890),(-.108,.850)], gold, 2, sharp=60)); P.append(rim([(-.108,.9005),(-.128,.9005)], 'velvet_red', 2))
    P.append(bx((1.404,.150,.045), (0,-.270,.858), gold, .005, 'lrb')); P.append(K.quad(1.36, .026, (0,-.2135,.9036), FACE_UP, 'velvet_red'))
    edge = _case(-.100, 2); slope = (-.085,1)
    for x in (.485,.235,-.035,-.315):                                             # struts that hold the frame apart
        b = _far((x,-.20), slope, edge); a = (x,-.20); L = math.dist(a,b); turn = math.degrees(math.atan2(b[1]-a[1], b[0]-a[0]))-90
        P.append(K.xform(loft([[(-.012,q*L,z-.034),(.012,q*L,z-.034),(.0125,q*L,z-.010),(.007,q*L,z),(-.007,q*L,z),(-.0125,q*L,z-.010)] for q, z in ((0,.905),(.07,.944),(.5,.948),(.92,.942),(1,.905))][::-1], gold, 40, cap0=False, cap1=False), (a[0],a[1],0), (0,0,turn)))
    hitch = _case(-.072, 2); n = 54
    for i in range(n):                                                            # tenor and treble: one strip per note, thinner towards the top
        x = -.245+.895*i/(n-1); a = (x,-.262); b = _far(a, (slope[0]*(1-i/n*.6),1), hitch); P.append(_ribbon(a, b, .0030-.0010*i/n, .9135, .9125, 'steel'))
    for i in range(24): a = (-.665+.395*i/23,-.262); P.append(_ribbon(a, (-.480+.52*i/23,.700-.13*max(0,i/23-.55)), .0046-.0012*i/23, .926, .924, 'brass'))   # copper-wound bass, crossing above
    R = random.Random(2); pins = [K.lathe([(.0036,0),(.0031,.026),(0,.0262)], 'steel', 3, sharp=180)]
    P += many(pins[0], [(-.655+1.31*i/87+R.uniform(-.002,.002),-.322+.024*(i%2),.902,R.uniform(0,120)) for i in range(88)])
    for i in range(62): x = -.660+.925*i/61; P.append(bx((.0098,.052,.020), (x,-.120+.035*(1-i/61),.9165 if x > -.25 else .928), 'void_black', 0, 'b'))
    P.append(bx((.96,.014,.012), (-.195,-.158,.945), lac, .003, 'lr'))
    br = [p for p in _case(-.225, 2)]; br = [p for p in br if p[0] > -.30 and p[1] > -.12]; P.append(K.sweep([(-.02,-.012),(.0,-.012),(.0,.012),(-.02,.012)], [(x,y,.892) for x, y in br], 'wood_walnut'))
    # --- lid on its stick, front flap folded back on top of it, brass hinge
    out = [p for p in _case(.008, 3) if p[1] > -.285]; out = [(.748,-.285)]+out+[(-.748,-.285)]
    lid = [slab(out, .020, lac, bev=.004, seg=2)]; flap = slab(rounded([(-.735,-.283),(.745,-.283),(.742,-.055),(-.735,-.055)], [.004,.004,.05,.01], 3), .018, lac, bev=.004); lid.append(K.xform(flap, (0,0,.0215)))
    lid += [K.tube([(-.60,-.284,.0205),(.60,-.284,.0205)], .0045, gold, 6), K.lathe([(.016,0),(.016,-.006),(.009,-.010),(0,-.010)][::-1], gold, 10, (.405,-.12,0))]
    P += [K.xform(K.xform(o, (.748,0,0)), (-.748,0,.984), (0,-LID_ANGLE,0)) for o in lid]
    P.append(K.tube([(-.745,-.27,.984),(-.745,.60,.984)], .0055, gold, 6))
    t = math.radians(LID_ANGLE); d = .405+.748; P += [K.tube([(.716,-.135,.972),(-.748+d*math.cos(t)+.010*math.sin(t),-.12,.984+d*math.sin(t)-.010*math.cos(t))], .0085, lac, 7), K.lathe([(.013,0),(.013,.014),(.009,.016)], gold, 8, (.716,-.135,.972))]
    # --- legs on brass castors, pedal lyre
    for x, y in ((-.615,-.555),(.615,-.555),(-.36,.60)):
        P += [bx((.135,.135,.075), (x,y,.628), lac, .006, 't', 2), K.lathe([(.029,.125),(.034,.150),(.048,.40),(.060,.575),(.064,.630)], lac, 8, (x,y,0), (0,0,22.5), sharp=30), K.lathe([(.026,.080),(.036,.086),(.036,.122),(.030,.128)], gold, 12, (x,y,0))]
        P += [bx((.012,.030,.060), (x+q*.022,y+.006,.030), gold, .002, 't') for q in (-1,1)]+[K.cyl(.030, .026, (x-.013,y+.008,.030), gold, 14, .004, rot=(0,90,0), bseg=1)]
    P += [bx((.25,.115,.070), (0,-.430,.045), lac, .008, seg=2), bx((.26,.06,.030), (0,-.430,.600), lac, .006, 't')]
    P += [loft([[(s*x+a*.011,-.430+b*.013,z) for a, b in ((-1,-1),(1,-1),(1,1),(-1,1))] for x, z in ((.045,.11),(.030,.20),(.050,.33),(.085,.47),(.100,.605))], lac, 60, cap0=False, cap1=False) for s in (-1,1)]
    for x in (-.062,0,.062):
        P += [K.tube([(x*.35,-.425,.11),(x*.35,-.425,.61)], .0035, gold, 5, caps=False), loft([[(x-w,y,z+.009),(x+w,y,z+.009),(x+w,y,z),(x-w,y,z)] for y, w, z in ((-.600,.014,.062),(-.590,.021,.063),(-.555,.022,.067),(-.500,.011,.072),(-.485,.011,.073))], gold, 50)]
    P += [K.tube([(s*.07,-.375,.085),(s*.11,-.14,.640)], .006, 'steel', 6, caps=False) for s in (-1,1)]
    return done(P)

@prop('piano_keys', lod=1, ao=.12, ground=False, solid=False)
def piano_keys():
    """The 88 keys of `piano_grand` (same origin): 52 white, 36 black. UV.x = key number 0..87 from the bass (constant over a key),
    UV.y = lever 0..1, so pressing key k by p (0..1) means: position.y -= p * .010 * uv.y for every vertex with round(uv.x) == k."""
    out = []; white = 0
    lever = lambda y: max(0, min(1, (KEY_FRONT+KEY_LEVER-y)/KEY_LEVER))
    def key(rings, mat, k):
        """rings: (y, half width, z top, z bottom) from the front edge to the back."""
        V = []; F = []; m = len(rings)
        for y, w, z1, z0, x in rings: V += [(x-w,y,z0),(x+w,y,z0),(x+w,y,z1),(x-w,y,z1)]
        F.append([0,1,2,3])
        for j in range(m-1): a, b = 4*j, 4*j+4; F += [[a+3,a+2,b+2,b+3],[a+2,a+1,b+1,b+2],[a,a+3,b+3,b]]
        return K.from_data(V, F, mat, [[(k, lever(V[i][1])) for i in f] for f in F], 'key', sharp=25)
    z = KEY_TOP; f = KEY_FRONT
    for k in range(88):
        if (k+9)%12 in (1,3,6,8,10):
            x = -26*KEY_PITCH+white*KEY_PITCH+dict(((1,-.0018),(3,.0018),(6,-.0022),(8,0),(10,.0022)))[(k+9)%12]
            out.append(key([(f+.0520,.0044,z+.0030,z-.004,x),(f+.0555,.0046,z+.0105,z-.004,x),(f+.0600,.0046,z+.0118,z-.004,x),(f+.166,.0050,z+.0118,z-.004,x)], 'laminate_dark', k))
        else:
            x = -26*KEY_PITCH+(white+.5)*KEY_PITCH; w = KEY_PITCH/2-.00055; white += 1
            out.append(key([(f+.0010,w-.0004,z-.0022,z-.021,x),(f+.0028,w,z,z-.021,x),(f+.168,w,z,z-.021,x)], 'laminate_white', k))
    return K.join(out)

@prop('piano_bench', lod=.5, ao=.4)
def piano_bench():
    """Adjustable bench, .74 x .36, seat at .50. Sits in front of the piano at y = -1.05, turned by nobody."""
    P = [K.xform(o, (0,0,.415)) for o in cushion(.74, .36, .080, .012, .010, 2, .035, 2, 'leather_black', True, .003)]
    P += [bx((.72,.34,.055), (0,0,.362), 'screen_black', .004, 'b')]
    for sx in (-1,1):
        for sy in (-1,1): P.append(loft([[(sx*.325+a*w,sy*.140+b*w,z) for a, b in ((-1,-1),(1,-1),(1,1),(-1,1))] for w, z in ((.014,.0),(.024,.36))], 'screen_black', cap0=False, cap1=False))
        P.append(K.xform(K.lathe([(.012,0),(.027,.013),(.027,.034),(0,.041)], 'screen_black', 9), (sx*.36,0,.390), (0,90*sx,0)))
    P += [bx((.61,.018,.030), (0,0,.150), 'screen_black', .003)]+[bx((.018,.27,.030), (s*.322,0,.150), 'screen_black', .003, 'fk') for s in (-1,1)]
    return done(P)
# ====================================================================================================================
# Moving walkway. Built from parts that butt together, all with the same cross-section (1.60 over all, 1.00 of pallet, rail at .98)
# and all travelling along +X:   end | section | section | ... | end
#   travelator            6.00 m of balustrade, repeats every 6 m                 travelator_end           landing plate, comb, newels
#   travelator_belt       its pallets (moving)                                    travelator_end_handrail  the loop round the newel (moving)
#   travelator_handrail   its two rubber rails (moving)                           travelator_end_glass     curved panes, for m.window
#   travelator_glass      its panes, for m.window
# A run of n sections starting at x = 0 is: sections at 3, 9, 15 ...; one end at x = 6 n with turn 0; the other at x = 0 with turn 180.
# ====================================================================================================================
WALK = dict(pallet=.50, glass=.600, half=.80, rail=.945, pitch=.40, ribs=40, newel=(.55,.580), radius=.365)

def _x_loft(section, xs, mat, side=1, sharp=30, **kw):
    """Loft an open (y,z) section along x, one ring per value in xs so that the light can vary; side = -1 mirrors it in y."""
    r = [[(x,side*y,z) for y, z in section][::-side] for x in xs]; return upright(loft(r, mat, sharp, cap0=False, cap1=False, closed=False, **kw))

# (y, z) sections of the +y balustrade, listed from the pallets outwards
_SKIRT = [(.503,.0),(.503,.112)]
_DECK = [(.503,.112),(.509,.132),(.527,.148),(.563,.156),(.588,.156)]
_OUTER = [(.612,.156),(.740,.156),(.776,.148),(.794,.132),(.800,.112)]
_CLAD = [(.800,.112),(.800,.012)]
_GUIDE = [(.582,.905),(.582,.925),(.618,.925),(.618,.905)]
_RAIL = [(.588,.919),(.566,.914),(.560,.924),(.563,.944),(.576,.957),(.600,.961),(.624,.957),(.637,.944),(.640,.924),(.634,.914),(.612,.919)]    # C-shaped rubber

@prop('travelator', lod=.5, ao=.4)
def travelator(length=6.0):
    """Balustrade section of the moving walkway. Pallets, rubber rails and glass are props of their own (list above)."""
    P = []; a = length/2; n = max(1, round(length)); xs = [-a+length*i/n for i in range(n+1)]
    for s in (-1,1):
        P += [_x_loft(_SKIRT, xs, 'steel', s), _x_loft(_DECK, xs, 'alu', s, 50), _x_loft(_OUTER, xs, 'alu', s, 50), _x_loft(_CLAD, xs, 'steel', s), _x_loft([(.788,.012),(.788,0)], xs[::n], 'void_black', s)]
        P += [_x_loft([(.588,.156),(.588,.128),(.612,.128),(.612,.156)], xs[::n], 'plastic_black', s), _x_loft([(.5025,.070),(.488,.074),(.488,.078),(.5025,.084)], xs, 'plastic_black', s), _x_loft(_GUIDE, xs, 'steel', s, 20)]
        m = max(1, round(length/2)); g = length/m
        for i in range(m):                                                        # joints: glass edges with a gap, seams in deck and cladding
            x = -a+g*i
            P += [K.quad(.012, .752, (x+e*.003,s*.600,.531), (0,0,-90 if e > 0 else 90), 'glass_green') for e in (-1,1)]
            P += [K.quad(.0025, .100, (x,s*.5026,.054), (0,0,0 if s > 0 else 180), 'void_black'), K.quad(.0025, .098, (x,s*.8006,.062), (0,0,180 if s > 0 else 0), 'void_black')]
            P.append(_x_loft([(y,z+.0005) for y, z in _OUTER], (x-.0012,x+.0012), 'void_black', s)); P.append(_x_loft([(y,z+.0005) for y, z in _DECK[:4]], (x-.0012,x+.0012), 'void_black', s))
            P += [K.xform(K.lathe([(.007,0),(.006,.003),(0,.0032)], 'steel_dark', 6, sharp=20), (x+g*q,s*.8003,.062), (-90*s,0,0)) for q in (.06,.5,.94)]
        P.append(dec('handrail', .20, .0611, (0,s*.8008,.066), (0,0,180 if s > 0 else 0)))
    return done(P)

@prop('travelator_belt', lod=.5, ao=.05, solid=False)
def travelator_belt(length=6.0):
    """Pallets of one section: 40 aluminium ribs between yellow edges, a joint every .40 m, tops at z = .004.
    To run by distance d: position.x = d mod .4 and uUvOff.x = -(d - d mod .4). The strip starts .40 m before its section (that part
    lies a hair lower), so nothing opens up at the entry; at the exit it slides under the landing plate. UV.x = metres along travel."""
    w, a, p = WALK['pallet'], length/2, WALK['pitch']; V = []; F = []; U = []; M = []; mats = ['steel','steel_dark','paint_yellow','void_black']
    def strip(ys, xs, mat, dz=0.):
        for x0, x1 in zip(xs, xs[1:]):
            for (y0,z0), (y1,z1) in zip(ys, ys[1:]):
                k = len(V); V.extend([(x0,y0,z0+dz),(x1,y0,z0+dz),(x1,y1,z1+dz),(x0,y1,z1+dz)]); F.append([k,k+1,k+2,k+3]); U.append([(x0,y0),(x1,y0),(x1,y1),(x0,y1)]); M.append(mats.index(mat))
    m = max(1, round(length/2)); xs = [-a+length*i/m for i in range(m+1)]; n = WALK['ribs']; g = 2*(w-.016)/n
    for span, dz in ((xs,0.),([-a-p,-a],-.0012)):
        strip([(-w,-.004),(w,-.004)], span, 'steel_dark', dz)
        for i in range(n): y = -w+.016+g*(i+.5); strip([(y-g*.34,-.001),(y-g*.24,.004),(y+g*.24,.004),(y+g*.34,-.001)], span, 'steel', dz)
        for s in (-1,1): y = s*(w-.007); strip([(y-.007,.0036),(y+.007,.0036)], span, 'paint_yellow', dz)
    for i in range(-1, round(length/p)): x = -a+p*i; strip([(-w,.0045),(w,.0045)], [x-.0022,x+.0022], 'void_black', -.0012 if i < 0 else 0)
    o = K.from_data(V, F, mats[0], U, 'travelator_belt', smooth=False)
    for k in mats[1:]: o.data.materials.append(MT.mat(k))
    o.data.polygons.foreach_set('material_index', M); return K.shade(K.weld(o), 50)

@prop('travelator_handrail', lod=1, ao=.12, solid=False)
def travelator_handrail(length=6.0):
    """The two rubber rails of one section. UV.x = metres along travel: uUvOff.x = -d makes them run."""
    n = max(1, round(length)); xs = [-length/2+length*i/n for i in range(n+1)]; return K.join([_rail([(x,0,1) for x in xs], s) for s in (-1,1)])

def _rail(path, s):
    """Rubber C-profile along (x, height offset from the straight run, direction of 'up' as an angle in radians or 1)."""
    zc = WALK['rail']-.008; R = []; L = [0]; pts = []
    for x, dz, t in path: a = 0. if t == 1 else t; pts.append((x, dz)); R.append([(x+(z-zc)*math.sin(a), s*y, zc+dz+(z-zc)*math.cos(a)) for y, z in _RAIL][::-s])
    for p, q in zip(pts, pts[1:]): L.append(L[-1]+math.dist(p, q))
    m = len(_RAIL); V = [p for r in R for p in r]; c = [0]
    for p, q in zip(_RAIL, _RAIL[1:]): c.append(c[-1]+math.dist(p, q))
    F = []; U = []; x0 = path[0][0]
    for j in range(len(R)-1):
        for i in range(m-1): F.append([j*m+i,j*m+i+1,(j+1)*m+i+1,(j+1)*m+i]); U.append([(x0+L[j],c[i]),(x0+L[j],c[i+1]),(x0+L[j+1],c[i+1]),(x0+L[j+1],c[i])])
    return K.from_data(V, F, 'plastic_black', U, 'rail', sharp=60)

@prop('travelator_glass', lod=1, solid=False)
def travelator_glass(length=6.0):
    """Panes of one section, both sides: single sheets for `m.window(...)`, UV = (metres along, height above the floor)."""
    m = max(1, round(length/2)); g = length/m; return K.join([pane([(-length/2+g*i+.003,s*.600),(-length/2+g*(i+1)-.003,s*.600)], .150, .908) for s in (-1,1) for i in range(m)])

def _newel(r, n, x1=0.0, x2=.36):
    """(x, z) line from the joint along the top, round the newel and back along the bottom, at radius r."""
    cx, cz = WALK['newel']; return [(x1,cz+r)]+[(cx+r*math.sin(math.pi*i/n), cz+r*math.cos(math.pi*i/n)) for i in range(n+1)]+[(x2,cz-r)]

@prop('travelator_end', lod=.45, ao=.4)
def travelator_end():
    """Either end of the walkway; the joint with the last section is at x = 0, everything lies between there and x = 1.30.
    Turn it by 180 degrees for the entry. Rails: `travelator_end_handrail`; glass: `travelator_end_glass`."""
    P = []; cx, cz = WALK['newel']; X0, X1 = .84, 1.12
    # landing plate with ribs, comb with yellow teeth that reach into the grooves
    P += [bx((1.24,1.60,.010), (.68,0,0), 'steel', .003, 'b')]; n = WALK['ribs']; w = WALK['pallet']; g = 2*(w-.016)/n
    P += [K.from_data([(.16,y-.010,.0104),(1.27,y-.010,.0104),(1.27,y+.010,.0104),(.16,y+.010,.0104)], [[0,1,2,3]], 'steel_dark', smooth=False) for y in [-.475+.05*i for i in range(20)]]
    V = [(.075,-w,.0135),(.075,w,.0135),(.004,-w,.0100),(.004,w,.0100),(.115,-w,.0100),(.115,w,.0100)]; P.append(K.from_data(V, [[2,0,1,3],[0,4,5,1]], 'plastic_yellow', sharp=60))
    for i in range(n+1): y = -w+.016+g*i; k = [(.006,y-g*.17,.0098),(.006,y+g*.17,.0098),(-.034,y,.0005)]; P.append(K.from_data(k, [[0,1,2]], 'plastic_yellow', smooth=False))
    P += [K.lathe([(.006,0),(.005,.0015),(0,.0016)], 'steel_dark', 6, (.095,y,.0110)) for y in (-.40,-.13,.13,.40)]
    for s in (-1,1):
        # skirt, deck and cladding run on and close in a rounded nose
        nose = lambda y0, y1, k: [(X0+(X1-X0)*math.sin(q), (y0+y1)/2+(y1-y0)/2*(1 if k else -1)*math.cos(q)) for q in (math.pi/2*i/5 for i in range(6))]
        plan = [(0,.503),(.45,.503)]+nose(.503,.800,False)+nose(.503,.800,True)[::-1][1:]+[(.45,.800),(0,.800)]
        inset = lambda d: [(x-(d if x > X0 else 0), .6515+(y-.6515)*(1-d/.1485)) for x, y in plan]
        wall = [[(x,s*y,z) for x, y in inset(d)] for d, z in ((0,.010),(0,.112),(.006,.132),(.024,.148),(.060,.156))]
        P.append(loft([r[::s] for r in wall[:2]], 'steel', 40, cap0=False, cap1=False, closed=False)); P.append(loft([r[::s] for r in wall[1:]], 'alu', 50, cap0=False, cap1=True, closed=False))
        # channel for the glass, box where the rail disappears, guide under the rail
        P += [bx((.62,.040,.012), (.30,s*.600,.152), 'plastic_black', .003, 'b')]
        P.append(K.xform(loft([rring(.17,.150,.030,.0,3),rring(.17,.150,.030,.075,3),rring(.150,.130,.030,.098,3)], 'plastic_black', 50, cap0=False), (.330,s*.600,.150))); P.append(K.xform(slab(K.rrect(.10,.080,.02,2), .004, 'void_black', caps='t'), (.4155,s*.600,.216), (0,90,0)))
        line = _newel(WALK['radius']-.034, 12, 0, .40); q = lambda k: [(x,s*(.600+k),z) for x, z in line]; P.append(loft([[a_, b_] for a_, b_ in zip(q(-.018), q(.018))], 'steel', 60, cap0=False, cap1=False, closed=False))
        P[-1] = _outward(P[-1], (cx,None,cz), -1); f = _newel(WALK['radius']-.034, 12, 0, .40)
        P.append(_outward(K.from_data([(x,s*(.600+k),z) for k in (-.0062,.0062) for x, z in _newel(WALK['radius']-.030, 12, 0, .40)], [[i,i+1,len(f)+i+1,len(f)+i] for i in range(len(f)-1)], 'glass_green', sharp=60), (cx,None,cz), 1))
        # stop button under a flap, running light, label
        P += [K.lathe([(.022,0),(.022,.004),(.016,.006),(.016,.012),(.013,.016),(0,.017)], 'plastic_red', 14, (.72,s*.655,.1555)), K.lathe([(.030,0),(.030,.0025),(.022,.003)], 'plastic_yellow', 14, (.72,s*.655,.1555))]
        P += [dec('handrail', .24, .0733, (.40,s*.8006,.064), (0,0,180 if s > 0 else 0)), dec('pinch', .045, .045, (.62,s*.5024,.060), (0,0,0 if s > 0 else 180))]
        P.append(K.xform(K.lathe([(.013,0),(.013,.003),(0,.0045)], 'em_green', 12), (X1-.0015,s*.6515,.080), (0,90,0)))
    return done(P)

def _outward(o, centre, sign):
    """Make the faces look away from (sign = 1) or towards (-1) an axis; None in `centre` marks the axis direction."""
    c = Vector([v or 0 for v in centre]); ax = [i for i, v in enumerate(centre) if v is None]; me = o.data; s = 0
    for f in me.polygons: d = f.center-c; [d.__setitem__(i, 0) for i in ax]; s += f.normal.dot(d)*f.area
    if s*sign < 0: me.flip_normals()
    return o

@prop('travelator_end_handrail', lod=1, ao=.12, solid=False)
def travelator_end_handrail():
    """Rubber rail round both newels of `travelator_end`, from the joint to where it dives into its box. UV.x = metres along travel."""
    cx, cz = WALK['newel']; r = WALK['radius']; n = 14; zc = WALK['rail']-.008
    path = [(0,0,1)]+[(cx+r*math.sin(t), cz+r*math.cos(t)-zc, t) for t in (math.pi*i/n for i in range(n+1))]+[(.40,cz-r-zc,math.pi)]
    return K.join([_rail(path, s) for s in (-1,1)])

@prop('travelator_end_glass', lod=1, solid=False)
def travelator_end_glass():
    """Panes of `travelator_end`: rounded end, single sheets for `m.window(...)`, UV = (metres along, height above the floor)."""
    out = []; r = WALK['radius']-.032; cx, cz = WALK['newel']; n = 12
    for s in (-1,1):
        pts = [(.003,.150),(cx,.150)]+[(cx+r*math.sin(math.pi*i/n), cz-r*math.cos(math.pi*i/n)) for i in range(n+1)]+[(.003,cz+r)]
        out.append(K.from_data([(x,s*.600,z) for x, z in pts], [list(range(len(pts)))], 'glass_clear', [pts], 'pane', smooth=False))
    return K.join(out)

# ====================================================================================================================
# Counters, signs, frames, doors.
# ====================================================================================================================
@prop('kiosk_checkin', lod=.4, ao=.45)
def kiosk_checkin():
    """Self-service check-in machine, .59 x .50, 1.68 high, used from the front. Screen: .330 x .528, centre (0,-.1136,1.3790), leaning
    back 12 degrees; it shows its own artwork until the engine puts something else in front of it."""
    P = [slab(K.rrect(.56,.50,.05,3), .014, 'steel', bev=.003, caps='t'), loft([rring(.40,.30,.05,.014,3,0,.02), rring(.40,.30,.05,.13,3,0,.02)], 'steel', 40, cap0=False, cap1=False)]
    P += [loft([rring(.394,.294,.05,.13,3,0,.02), rring(.36,.235,.05,.55,3,0,.035), rring(.36,.225,.05,.86,3,0,.045)], 'laminate_white', 40, cap0=False, cap1=False), K.quad(.0025, .70, (0,.1645,.50), (0,0,180), 'void_black')]
    P += [bolt((x,y,.014), .008, 'steel', h=.3, seg=6) for x in (-.24,.24) for y in (-.20,.20)]
    # sloping desk with the two slots, a pass that was never taken, a passport reader that is still awake
    side = rounded([(-.235,.835),(-.235,.868),(.085,.985),(.150,.985),(.150,.86),(.10,.80)], [.012,.014,.0,.02,.03,.03], 2)
    P.append(along_x(side, -.225, .225, 'laminate_white', bev=.006, seg=2)); t = math.degrees(math.atan2(.985-.868,.32)); o = lambda x, d, h=.001: (x, -.235+d*math.cos(math.radians(t))-h*math.sin(math.radians(t)), .868+d*math.sin(math.radians(t))+h*math.cos(math.radians(t)))
    P += [dec('kiosk_slots', .40, .1556, o(0,.17), (t-90,0,0)), K.xform(K.join([bx((.150,.012,.012), (0,0,0), 'plastic_black', .003, 'b'), K.quad(.128, .07, (0,.0025,.034), (-18,0,0), 'paper'), K.quad(.128, .07, (0,.0031,.034), (-18,0,180), 'paper')]), o(-.098,.166), (t-0,0,0))]
    P += [K.xform(K.join([bx((.150,.030,.016), (0,0,0), 'plastic_black', .004, 'b', 2), K.quad(.120, .004, (0,-.0154,.008), mat='em_green')]), o(.100,.168), (t,0,0))]
    # head: bezel, glass, picture; a light line down both edges, which shines to the side only: from the front a strip this thin breaks into dashes
    w, h = .330, .528; H = [along_y(rounded(rect(w+.07,h+.10,0,-.008), .035, 3), -.018, .012, 'laminate_dark', bev=.004, seg=2)]
    H += [loft([[(x*k,y,z*(1-(1-k)*.6)-.008) for x, z in rounded(rect(w+.07,h+.10), .035, 3)][::-1] for y, k in ((.012,1),(.040,.97),(.082,.72))], 'laminate_white', 50, cap0=False), K.quad(w+.02, h+.02, (0,-.0184,0), mat='screen_black'), dec('kiosk', w, h, (0,-.0190,0), emit=True)]
    H += [K.quad(.019, h+.02, (q*(w/2+.0353),-.004,-.008), (0,0,90*q), 'em_white') for q in (-1,1)]+[K.lathe([(.007,0),(.007,.002),(0,.003)], 'screen_black', 10, (0,-.018,h/2+.022), (90,0,0)), dec('brand_cx', .06, .015, (0,-.0184,-h/2-.032), part=(0,.1,.70,.9)), louvre(.18, .10, 6, (0,.0824,.10), (0,0,180))]
    P += [K.xform(q, (0,-.095,1.375), (-12,0,0)) for q in H]
    P += [loft([rring(.20,.09,.02,z,2,0,y) for z, y in ((.95,.090),(1.14,.070),(1.34,-.005))], 'laminate_dark', 50, cap0=False, cap1=False)]
    # card terminal on an arm, lost-looking
    P += [K.xform(K.join([loft([rring(.080,.150,.012,0,2),rring(.082,.152,.014,.016,2),rring(.078,.148,.012,.022,2)], 'plastic_black', cap0=False), dec('pinpad', .066, .1066, (0,.012,.0224), FACE_UP)]), (.262,-.11,.965), (32,0,8)), K.tube([(.20,.05,.90),(.255,.02,.915),(.262,-.09,.965)], .010, 'steel', 6, .04, 2)]
    return done(P)

def arc_loft(section, r, a0, a1, n, mat, sharp=35, caps=False):
    """Sweep a (radial offset, height) section round the origin at radius r; angles in degrees, 0 = +X, -90 = the front.
    Material lies to the left of the section's direction: upwards looks outwards, downwards looks at the centre, inwards looks up."""
    A = [math.radians(a0+(a1-a0)*i/n) for i in range(n+1)]
    return loft([[((r+q)*math.cos(t), (r+q)*math.sin(t), z) for q, z in section][::-1] for t in A], mat, sharp, cap0=caps, cap1=caps, closed=caps)

@prop('info_desk', lod=.4, ao=.5)
def info_desk():
    """Curved information desk: 3.50 wide, 1.77 deep, open at the back. Ledge for visitors at 1.10, work top at .74 behind it.
    The band sign on its two posts reaches 2.52. Somebody will be back in five minutes."""
    P = []; r = 1.72; cy = .80; a0, a1 = -168., -12.; n = 26; q = lambda s, m, k=n, sh=35, c=False: P.append(K.xform(arc_loft(s, r, a0, a1, k, m, sh, c), (0,cy,0)))
    # shell: recessed plinth with a line of light, timber front made of upright battens, stone ledge
    q([(-.10,.0),(-.10,.10)], 'void_black', 13); q([(-.075,.094),(-.075,.104)], 'em_shelf', 13); q([(-.10,.105),(-.02,.105)], 'laminate_dark', 13); q([(-.022,.105),(-.022,1.055)], 'wood_walnut')
    q([(-.258,1.064),(.060,1.064),(.066,1.070),(.066,1.094),(.058,1.100),(-.250,1.100),(-.258,1.094)], 'stone_dark', sh=30, c=True)
    m = 64
    for i in range(m):
        t = math.radians(a0+(a1-a0)*(i+.5)/m); w = .0245; P.append(K.xform(K.from_data([(-w,.0,.112),(-w+.004,-.022,.112),(w-.004,-.022,.112),(w,.0,.112),(-w,.0,1.052),(-w+.004,-.022,1.052),(w-.004,-.022,1.052),(w,.0,1.052)], [[1,2,6,5],[0,1,5,4],[2,3,7,6]], 'wood_oak', [[(v,.09*(i%9)-u) for u, v in ((0,.112),(.045,.112),(.045,1.052),(0,1.052))]]*3, sharp=20), ((r-.022)*math.cos(t), cy+(r-.022)*math.sin(t), 0), (0,0,math.degrees(t)+90)))
    # behind it: work top, back panel, drawers
    q([(-.10,1.064),(-.10,.740)], 'laminate_white'); q([(-.10,.740),(-.660,.740),(-.666,.734),(-.666,.708),(-.660,.704)], 'laminate_grey', sh=30); q([(-.12,.704),(-.12,.02)], 'laminate_dark', 13)
    for t0, t1 in ((-150,-128),(-52,-30)):
        s = [(-.61,.70),(-.61,.03)]; P.append(K.xform(arc_loft(s, r, t0, t1, 4, 'laminate_white'), (0,cy,0)))
        for t in (t0, t1): c, d = math.cos(math.radians(t)), math.sin(math.radians(t)); P.append(_two(K.from_data([((r-.12)*c,cy+(r-.12)*d,.02),((r-.61)*c,cy+(r-.61)*d,.02),((r-.61)*c,cy+(r-.61)*d,.704),((r-.12)*c,cy+(r-.12)*d,.704)], [[0,1,2,3]], 'laminate_white', smooth=False)))
        for z in (.25,.47): P.append(K.xform(arc_loft([(-.6105,z),(-.6105,z-.004)], r, t0, t1, 4, 'void_black'), (0,cy,0)))
    for t in (a0, a1):                                                            # cheeks
        c, d = math.cos(math.radians(t)), math.sin(math.radians(t)); sec = [(.0,.0),(.0,1.0635),(-.255,1.0635),(-.255,.745),(-.665,.745),(-.665,.0)]
        o = K.xform(upright(slab(sec, .026, 'wood_walnut', bev=.003)), (0,0,0), (90,0,0)); P.append(K.xform(o, (r*c-.013*d, cy+r*d+.013*c, 0), (0,0,t)))
    # yellow i, let into the battens; band sign on two posts
    P += [K.xform(K.join([bx((.46,.030,.46), (0,0,0), 'paint_yellow', .004, 'k'), dec('info_i', .44, .44, (0,-.0158,.23))]), (0,cy-r-.012,.36))]
    R2 = 1.30; b0, b1 = -122., -58.; z0, z1 = 2.24, 2.50; u0, v0, u1, v1 = art('hdr_info')
    for sg, rr in ((1,R2+.03),(-1,R2-.03)):
        k = 10; V = []; F = []; T = []
        for i in range(k+1): t = math.radians(b0+(b1-b0)*i/k); V += [(rr*math.cos(t),cy+rr*math.sin(t),z0),(rr*math.cos(t),cy+rr*math.sin(t),z1)]
        for i in range(k): a_, b_ = [u0+(u1-u0)*(j/k if sg > 0 else 1-j/k) for j in (i,i+1)]; f = [2*i,2*i+2,2*i+3,2*i+1]; tt = [(a_,v0),(b_,v0),(b_,v1),(a_,v1)]; F.append(f if sg > 0 else f[::-1]); T.append(tt if sg > 0 else tt[::-1])
        P.append(K.from_data(V, F, 'decal_emit', T))
    for z, f in ((z1,1),(z0,-1)): P.append(K.xform(arc_loft([(-.034,z-.004*f),(-.034,z+.010*f),(.034,z+.010*f),(.034,z-.004*f)][::-f], R2, b0, b1, 10, 'alu_dark'), (0,cy,0)))
    for t in (b0, b1):
        c, d = math.cos(math.radians(t)), math.sin(math.radians(t)); P += [K.lathe([(.024,.74),(.024,2.52),(0,2.522)], 'steel', 12, (R2*c,cy+R2*d,0)), K.lathe([(.05,.7405),(.05,.748),(.026,.752)], 'steel', 14, (R2*c,cy+R2*d,0)), K.xform(bx((.012,.068,z1-z0+.02), (0,0,z0-.010), 'alu_dark', 0, 'b'), (R2*c,cy+R2*d,0), (0,0,t+90))]
    # what is on it
    def on(t, off, z): t = math.radians(t); return ((r+off)*math.cos(t), cy+(r+off)*math.sin(t), z)
    scr = K.join([along_y(rounded(rect(.50,.31), .010, 2), -.012, .010, 'plastic_black', bev=.002), dec('directory', .47, .28, (0,.0104,0), FACE_BACK, True, (0,0,1,.341)), bx((.05,.04,.17), (0,-.022,-.20), 'plastic_black', .005, 'b'), bx((.22,.18,.012), (0,-.03,-.222), 'plastic_black', .005, 'b')])
    P += [K.xform(scr, on(-79,-.40,.964), (8,0,11)), K.xform(K.join([bx((.40,.14,.016), (0,0,0), 'plastic_black', .004, 'b'), dec('keys', .38, .125, (0,0,.0165), (-90,0,180))]), on(-79,-.57,.742), (0,0,11)), *[K.xform(o, on(-101,-.45,.742), (0,0,-14)) for o in desk_phone()]]
    P += [K.xform(easel('back5', .20, .0933), on(-97,-.10,1.1005), (0,0,-6)), *[K.xform(o, on(-84,-.05,1.1005)) for o in (K.lathe([(.042,0),(.042,.006),(.036,.010)], 'plastic_black', 16), K.lathe([(.035,.010),(.034,.020),(.026,.034),(.010,.041),(.004,.041),(.004,.050),(0,.051)], 'brass', 16, sharp=50))]]
    P += [K.xform(paper_cup((0,0,0), False), on(-112,-.36,.741)), bx((.21,.297,.006), on(-136,-.42,.741), 'paper', 0, 'b', rot=(0,0,-38)), dec('form', .19, .266, on(-136,-.42,.7475), (-90,0,142)), bx((.10,.21,.03), on(-104,-.12,1.1005), 'paper', 0, 'b', rot=(0,0,12)), dec('directory', .10, .1742, tuple(Vector(on(-104,-.12,1.1312))), (-90,0,12), part=(0,0,1,1))]
    P.append(stool((.12,.10,0), 160)); return done(P)

def desk_phone():
    """Office telephone, seen from behind the desk (its front looks towards +Y). The receiver lies next to it: somebody was on hold."""
    P = [along_x([(-.095,0),(.095,0),(.095,.058),(.080,.062),(-.090,.026),(-.095,.022)], -.085, .085, 'plastic_black', bev=.003, caps='tb')]
    t = math.degrees(math.atan2(.036,.170)); P.append(dec('pinpad', .072, .070, (.028,-.022,.0415), (-90+t,0,180), part=(0,.40,1,1)))
    P += [bx((.050,.175,.012), (-.055,-.004,.040), 'void_black', .003, 'b', rot=(t,0,0))]
    grip = lambda x, z, r, h: [(x, r*math.cos(TAU*i/8), z+h*math.sin(TAU*i/8)) for i in range(8)]
    ear = loft([grip(*q) for q in ((-.102,.020,.012,.012),(-.098,.020,.024,.020),(-.066,.022,.025,.021),(-.054,.036,.015,.011),(0,.041,.014,.010),(.054,.036,.015,.011),(.066,.022,.025,.021),(.098,.020,.024,.020),(.102,.020,.012,.012))], 'plastic_black', 50)
    P.append(K.xform(ear, (-.225,-.030,0), (0,0,62))); n = 34                                     # coiled cord
    P.append(K.tube([(-.085-.095*i/n+.007*math.cos(i*2.4), .05-.150*i/n+.012*math.sin(math.pi*i/n), .011+.007*math.sin(i*2.4)) for i in range(n+1)], .0026, 'plastic_black', 4, caps=False)); return P

def _two(o):
    """Give a sheet a second face."""
    return K.join([o, K.xform(_flip(K.copy(o)), (0,0,0))])

@prop('bench_round', lod=.45, ao=.45)
def bench_round(arc=90.0, radius=5.0):
    """Quarter of a circular bench: seat .52 deep at .455, its middle at radius 5.00. The origin is the CENTRE OF THE CIRCLE and the
    segment lies towards -Y, so four copies turned by 0, 90, 180, 270 close the ring (leave gaps by building shorter arcs)."""
    P = []; n = max(4, round(arc/5)); a0, a1 = -90-arc/2, -90+arc/2; gap = math.degrees(.004/radius); W = .52; b = 4; w = (W-.010*(b-1))/b
    for i in range(b):                                                            # four laminated oak boards, edges eased
        q0 = -W/2+i*(w+.010); o = q0+w; dz = .003 if i in (0,b-1) else 0
        P.append(upright(arc_loft([(q0,.415),(o,.415),(o,.449-dz),(o-.006,.455-dz),(q0+.006,.455-dz),(q0,.449-dz)], radius, a0+gap, a1-gap, n, 'wood_oak', 30, True)))
    P += [arc_loft([(-W/2+.05,.414),(-W/2+.05,.385),(-W/2+.09,.385),(-W/2+.09,.414)], radius, a0+gap, a1-gap, n//2, 'steel_dark', 30), arc_loft([(W/2-.09,.414),(W/2-.09,.385),(W/2-.05,.385),(W/2-.05,.414)], radius, a0+gap, a1-gap, n//2, 'steel_dark', 30)]
    m = max(2, round(arc/18)); leg = rounded([(-.20,0),(-.20,.012),(-.165,.030),(-.150,.36),(-.205,.386),(.205,.386),(.150,.36),(.165,.030),(.20,.012),(.20,0)], [0,0,.02,.05,0,0,.05,.02,0,0], 2)
    for i in range(m+1):
        t = a0+(a1-a0)*(i+(.10 if i == 0 else -.10 if i == m else 0))/m; c, d = math.cos(math.radians(t)), math.sin(math.radians(t))
        P.append(K.xform(loft([[(x*k,y,.19+(z-.19)*k) for x, z in leg] for y, k in ((-.007,.990),(-.005,1),(.005,1),(.007,.990))], 'steel', 30), (radius*c,radius*d,0), (0,0,t))); P.append(K.xform(slab(K.rrect(.44,.08,.012,1), .006, 'steel', bev=.0015, caps='t'), (radius*c,radius*d,0), (0,0,t)))
        P += [bolt(((radius+k)*c,(radius+k)*d,.006), .007, 'steel', h=.4, seg=6) for k in (-.185,.185)]
    return done(P)

@prop('directory_totem', lod=.5, ao=.45)
def directory_totem():
    """Lit directory, .86 wide, .15 deep, 2.16 high, the same on both sides. Picture: .720 x 1.2545, centre z = 1.265, in the planes
    y = -.0765 and y = +.0765 (the engine can put its own in front, at .079)."""
    P = [slab(K.rrect(1.00,.44,.03,3), .016, 'steel', bev=.003, caps='t'), K.xform(slab(K.rrect(.82,.12,.02,2), .115, 'void_black', caps=''), (0,0,.016))]
    P += [K.xform(slab(K.rrect(.86,.150,.022,3), 2.02, 'alu_dark', bev=.004, caps='t'), (0,0,.130)), K.xform(slab(K.rrect(.864,.154,.024,3), .012, 'paint_yellow', caps='tb'), (0,0,.128))]
    for r in (0,180):
        P += [K.xform(o, rot=(0,0,r)) for o in (K.quad(.768, 1.93, (0,-.0755,1.165), mat='screen_black'), dec('directory', .720, 1.2545, (0,-.0765,1.265), emit=True), dec('hdr_info', .30, .0688, (-.21,-.0765,2.010), emit=True), dec('handrail', .20, .0611, (.26,-.0765,.42), part=(0,0,1,1)), K.quad(.720, .003, (0,-.0765,.585), mat='alu'))]
    P += [bolt((x,y,.016), .008, 'steel', h=.3, seg=6) for x in (-.45,.45) for y in (-.17,.17)]
    P += [K.quad(.0025, 1.9, (s*.4304,0,1.14), (0,0,90*s), 'void_black') for s in (-1,1)]+[K.lathe([(.009,0),(.009,.003),(0,.004)], 'chrome', 8, (.4302,.03,.34), (0,90,0))]
    return done(P)

def _lightbox(w, h, z0, depth, legs):
    """Advert light box against the plane y = 0. Opening w x h from z0 upwards; its glass is at y = -(depth - .010)."""
    P = []; b = .045; W, H = w+2*b, h+2*b; zc = z0+h/2; f = -depth
    frame = lambda k, y: [(x,y,z+zc) for x, z in rounded(rect(W-2*k,H-2*k), max(.004,.016-k*.3), 2)]
    P.append(loft([frame(0,0),frame(0,f+.006),frame(.004,f),frame(b-.004,f),frame(b,f+.012)], 'alu', 30, cap0=False, cap1=False))
    P += [K.quad(w+.004, h+.004, (0,f+.0115,zc), mat='screen_black'), K.quad(W-.002, H-.002, (0,-.0005,zc), FACE_BACK, 'paint_dark')]
    P += [K.quad(.0012, b*1.36, (sx*(W/2-b/2),f-.0003,zc+sz*(H/2-b/2)), (0,45*sx*sz,0), 'void_black') for sx in (-1,1) for sz in (-1,1)]        # mitres
    P += [K.lathe([(.006,0),(.006,.002),(0,.003)], 'steel_dark', 8, (x,f,zc-H/2+b/2), (90,0,0)) for x in (-w/2+.12,w/2-.12)]
    if legs == 'plinth': P += [bx((W-.10,.10,z0-b+.002), (0,-.075,0), 'paint_dark', .003, 'tb'), bx((W-.04,depth+.02,.014), (0,-depth/2,0), 'steel', .003, 'b')]
    else:
        for s in (-1,1): x = s*(w/2-.28); P += [bx((.050,.030,z0-b+.004), (x,-.050,0), 'steel', .003, 'tb'), bx((.14,.15,.008), (x,-.080,0), 'steel', .002, 'b')]
    return done(P)

@prop('ad_lightbox_v', lod=.6, ao=.35)
def ad_lightbox_v():
    """Portrait light box on a plinth, back in the plane y = 0. The engine puts a 1.200 x 1.800 picture, centre z = 1.35, at y = -.15;
    the dark glass behind it is at y = -.1435, the frame ends at y = -.155."""
    return _lightbox(1.20, 1.80, .45, .155, 'plinth')

@prop('ad_lightbox_h', lod=.6, ao=.35)
def ad_lightbox_h():
    """Landscape light box on two feet, back in the plane y = 0. The engine puts a 3.000 x 1.500 picture, centre z = 1.55, at y = -.14;
    the dark glass behind it is at y = -.1335, the frame ends at y = -.145."""
    return _lightbox(3.00, 1.50, .80, .145, 'feet')

@prop('display_monitor', lod=.6, ao=.2, ground=False, solid=False)
def display_monitor(drop=.45):
    """55-inch screen hanging from the ceiling; the origin is the ceiling plate. Active area 1.210 x .680, centre (0,-.0385,-.845),
    leaning forward 8 degrees (normal (0,-.990,-.139)); the engine draws 1 mm in front of the dark glass."""
    w, h = 1.210, .680; P = [K.xform(slab(K.rrect(.34,.16,.015,2), .010, 'paint_dark', bev=.002, caps='b'), (0,0,-.010))]
    P += [K.lathe([(.018,-drop-.14),(.018,-.010)], 'paint_dark', 10, (x,0,0)) for x in (-.11,.11)]+[bx((.34,.030,.10), (0,.012,-drop-.20), 'paint_dark', .004)]
    H = [along_y(rounded(rect(w+.026,h+.036,0,-.005), .008, 2), -.010, .022, 'plastic_black', bev=.003), K.quad(w, h, (0,-.0104,0), mat='screen_black')]
    H += [loft([[(x*k,y,z*(1-(1-k)*1.2)-.005) for x, z in rounded(rect(w+.026,h+.036), .008, 2)][::-1] for y, k in ((.022,1),(.030,.96),(.055,.80))], 'plastic_black', 40, cap0=False), louvre(.60, .06, 4, (0,.0554,.20), (0,0,180)), K.quad(.008, .003, (.56,-.0104,-h/2-.013), mat='em_red')]
    P += [K.xform(o, (0,-.028,-drop-.395), (8,0,0)) for o in H]; P.append(K.tube([(.06,.02,-.012),(.075,.035,-.25),(.05,.040,-drop-.16)], .005, 'plastic_black', 5, caps=False))
    return done(P)

def _leaf(w, h, windows, mat, t=.044, back=True):
    """Door leaf standing on z = 0, hinge edge at x = 0, front at y = -t/2, with glazed openings [(x0, z0, x1, z1), ...]. The faces are laid
    out as a grid of quads around the openings, which keeps slivers out of large plain surfaces."""
    e = .0025; y = t/2; xs = sorted({e, w-e, *[q for o in windows for q in (o[0],o[2])]}); zs = sorted({e, h-e, *[q for o in windows for q in (o[1],o[3])]})
    def ring(k, q):
        X = [k]+xs[1:-1]+[w-k]; Z = [k]+zs[1:-1]+[h-k]; return [(x,q,k) for x in X]+[(w-k,q,z) for z in Z[1:]]+[(x,q,h-k) for x in X[-2::-1]]+[(k,q,z) for z in Z[-2:0:-1]]
    P = [loft([ring(e,y),ring(0,y-e),ring(0,-y+e),ring(e,-y)], mat, 30, cap0=False, cap1=False)]; V = []; F = []; U = []
    for x0, x1 in zip(xs, xs[1:]):
        for z0, z1 in zip(zs, zs[1:]):
            if any(o[0] < (x0+x1)/2 < o[2] and o[1] < (z0+z1)/2 < o[3] for o in windows): continue
            for q in (-y,y) if back else (-y,): k = len(V); c = [(x0,z0),(x1,z0),(x1,z1),(x0,z1)][::1 if q < 0 else -1]; V += [(a_,q,b_) for a_, b_ in c]; F.append([k,k+1,k+2,k+3]); U.append(c)
    P.append(K.weld(K.from_data(V, F, mat, U, 'leaf', sharp=30)))
    for x0, z0, x1, z1 in windows:                                                # glazing bead and dark glass on both faces
        r = lambda k, q: [(x0+k,q,z0+k),(x1-k,q,z0+k),(x1-k,q,z1-k),(x0+k,q,z1-k)]
        for s in (-1,1) if back else (-1,):
            bead = [r(-.018,s*y),r(-.018,s*(y+.004)),r(-.004,s*(y+.004)),r(.006,s*(y-.006))]; P.append(loft(bead if s < 0 else [q[::-1] for q in bead], 'steel', 20, cap0=False, cap1=False))
            P.append(K.quad(x1-x0, z1-z0, ((x0+x1)/2,s*(y-.006),(z0+z1)/2), (0,0,0 if s < 0 else 180), 'screen_black'))
    return P

def _frame(w, h, b, y0, y1, mat, caps='t'):
    """Door frame round a clear opening w x h; caps = 'tb' closes its back as well."""
    a = w/2; return along_y([(-a-b,0),(-a,0),(-a,h),(a,h),(a,0),(a+b,0),(a+b,h+b),(-a-b,h+b)], y0, y1, mat, bev=.003, caps=caps)

@prop('door_double_steel', lod=.5, ao=.35)
def door_double_steel():
    """Pair of grey service doors in a frame, 1.60 x 2.10 clear, 1.76 x 2.18 over all. Stands in front of a wall in the plane y = 0 and
    needs no opening behind it; the frame projects .055."""
    P = [_frame(1.60, 2.10, .08, -.055, 0, 'paint_dark'), K.quad(1.60, 2.10, (0,-.0015,1.05), mat='void_black')]
    for s in (-1,1):
        o = K.join(_leaf(.792, 2.085, [(.52,1.22,.66,1.86)], 'paint_grey', back=False)); P.append(K.xform(K.xform(o, scale=(-1,1,1)) if s > 0 else o, (s*.797,-.0235,.008)))
        P += [bx((.74,.0022,.26), (s*.40,-.0466,.03), 'steel', 0, 'kb'), bx((.075,.0025,.30), (s*.075,-.0468,.96), 'steel', 0, 'k'), dec('push', .060, .0277, (s*.075,-.0484,1.21))]
        P += [K.lathe([(.0085,z),(.0085,z+.10)], 'steel', 7, (s*.797,-.052,0)) for z in (.22,1.02,1.80)]
        P += [bx((.24,.040,.055), (s*.56,-.0655,1.985), 'steel_dark', .004, 'k'), K.tube([(s*.50,-.080,2.045),(s*.42,-.115,2.095),(s*.62,-.060,2.140)], .006, 'steel_dark', 5)]
    P += [K.quad(.004, 2.08, (0,-.0462,1.05), mat='void_black'), dec('door_auth', .40, .1238, (-.44,-.0462,1.02)), dec('door_alarm', .24, .1275, (.42,-.0462,1.04)), bx((1.60,.055,.006), (0,-.0275,0), 'steel', .002, 'kb')]
    return done(P)

JETDOOR = dict(w=1.60, h=2.12, leaf=.797, y=-.012, z=.012)                       # clear opening; leaf width; plane and sill height of the leaves

@prop('door_jetbridge_frame', lod=.5, ao=.4, solid=False)
def door_jetbridge_frame():
    """Frame of the jet bridge door without its leaves: 1.92 x 2.30 over all, clear opening 1.60 x 2.12, from y = -.10 to y = +.09."""
    w, h = JETDOOR['w'], JETDOOR['h']; P = [_frame(w, h, .16, -.10, .09, 'laminate_white', 'tb'), _frame(w, h, .030, -.108, -.098, 'steel')]
    # sill: hazard edge towards the hall, ribbed aluminium, brush strip
    n = 10; P += [bx((w,.19,.008), (0,-.005,0), 'alu', .002, 'b'), bx((w,.052,.010), (0,-.126,0), 'steel_dark', .003, 'b')]+[dec('hazard', w/n, .046, (-w/2+(i+.5)*w/n,-.126,.0104), FACE_UP) for i in range(n)]
    P += [K.from_data([(-w/2,y-.004,.0084),(w/2,y-.004,.0084),(w/2,y+.004,.0084),(-w/2,y+.004,.0084)], [[0,1,2,3]], 'steel_dark', smooth=False) for y in (-.075,-.055,.040,.060)]
    # sliding-arm closer cover, status lamp, sign, card reader with its conduit, emergency release
    P += [bx((1.10,.036,.075), (0,-.116,h+.055), 'laminate_white', .004, 'k'), K.quad(.090, .012, (0,-.1344,h+.092), mat='em_red')]
    x = w/2+.082; P += [K.xform(K.join([bx((.092,.026,.150), (0,-.013,0), 'plastic_black', .006, 'k', 2), dec('reader', .078, .1276, (0,-.0264,.075), emit=False), K.quad(.056, .005, (0,-.0268,.0325), mat='em_red')]), (x,-.100,1.05)), K.tube([(x,-.106,1.20),(x,-.106,h+.10),(.55,-.106,h+.10)], .006, 'steel', 6, .02, 2, caps=False)]
    P += [K.xform(K.join([bx((.086,.036,.086), (0,-.018,0), 'plastic_green', .004, 'k'), bx((.052,.004,.040), (0,-.0375,.022), 'plastic_white', 0, 'k')]), (x,-.100,1.32))]
    P += [dec('door_alarm', .128, .068, (-x,-.1004,1.42))]
    return done(P)

@prop('door_jetbridge_leaf', lod=.5, ao=.25, ground=False, solid=False)
def door_jetbridge_leaf():
    """One leaf of the jet bridge door, .797 x 2.10. The origin is the foot of the hinge line, the leaf extends along +X, front towards -Y;
    both faces are finished alike. Left leaf: position (-.798,-.012,.012), opens inwards (away from the hall) with a positive turn.
    Right leaf: the same prop at (+.798,-.012,.012) turned by 180 degrees, opens with a negative turn."""
    w, h = JETDOOR['leaf'], 2.10; P = _leaf(w, h, [(.215,.94,.595,1.86)], 'laminate_white')
    for s in (-1,1):
        r = 0 if s < 0 else 180; P += [bx((w-.05,.0024,.30), (w/2,s*.0232,.012), 'steel', 0, 'b'+('k' if s < 0 else 'f')), dec('push', .065, .030, (w-.105,s*.0228,1.245), (0,0,r))]
        y = s*.022; P.append(K.tube([(w-.085,y,.86),(w-.085,y+s*.052,.86),(w-.085,y+s*.052,1.19),(w-.085,y,1.19)], .012, 'steel', 8, .03, 3)); P += [K.lathe([(.020,0),(.020,.004),(.012,.005)], 'steel', 10, (w-.085,y,z), (-90*s,0,0)) for z in (.86,1.19)]
        P.append(K.xform(K.lathe([(.024,0),(.024,.005),(.010,.006),(.010,.012),(0,.0125)], 'steel', 12), (w-.085,y,.74), (-90*s,0,0)))
    P += [K.lathe([(.009,z),(.009,z+.11)], 'steel', 7, (0,s*.022,0)) for z in (.16,1.0,1.83) for s in (-1,1)]+[bx((.010,.020,h-.02), (w-.004,0,.01), 'plastic_black', .003, 'btl')]
    return done(P)

@prop('door_jetbridge', lod=.45, ao=.4)
def door_jetbridge():
    """The jet bridge door, closed: `door_jetbridge_frame` with both leaves. Clear 1.60 x 2.12, 1.92 x 2.30 over all, from y = -.15 (sill) to y = +.09."""
    f = door_jetbridge_frame(); y, z = JETDOOR['y'], JETDOOR['z']; l = door_jetbridge_leaf(); r = K.copy(l)
    return done([f, K.xform(l, (-.798,y,z)), K.xform(r, (.798,y,z), (0,0,180)), K.quad(1.62, 2.13, (0,.050,1.065), mat='void_black')])
# ====================================================================================================================
# The decal sheet. Everything is drawn six times too large and scaled down, in pixels of the finished sheet.
# Brands, people and places are invented. The voice is the one of docs/SPEC.md: polite, bureaucratic, a little too personal.
# ====================================================================================================================
_SS = 6
_DRAWN = dict(xray_a=(232,145), xray_b=(144,90), directory=(118,206), kiosk=(100,160))                     # drawn at this size, stored larger (see _ART)
# The tune of src/audio/things.js: (beat, steps above the lowest line of the staff, beats, held back). Eight bars of three.
_TUNE = [(0,6,1,0),(1,3,1,0),(2,2,1,0),(3,1,3,1),(6,4,1,0),(7,3,1,0),(8,0,1,0),(9,1,3,1),(12,6,1,0),(13,3,1,0),(14,2,1,0),(15,1,1,0),(16,3,1,0),(17,6,1,1),(18,7,2,0),(20,-2,1,0),(21,6,3,1)]
_FACES = dict(sans7=('assets/fonts/inter-700.woff2',), sans5=('assets/fonts/inter-500.woff2',), mono7=('assets/fonts/b612mono-700.woff2',), mono4=('assets/fonts/b612mono-400.woff2',),
              serif=('/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf','assets/fonts/inter-500.woff2'), serif7=('/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf','assets/fonts/inter-700.woff2'),
              serifi=('/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf','assets/fonts/inter-500.woff2'), light=('/usr/share/fonts/opentype/inter/InterDisplay-Light.otf','assets/fonts/inter-500.woff2'))

class Ink:
    """A small drawing surface: colours are sRGB 0..255 tuples or greys, lengths are finished pixels."""
    def __init__(self, w, h, bg=(255,255,255), rough=.45):
        from PIL import Image, ImageDraw
        self.w, self.h = w, h; self.im = Image.new('RGB', (w*_SS, h*_SS), self.c(bg)); self.rg = Image.new('L', self.im.size, int(rough*255)); self.d = ImageDraw.Draw(self.im); self.dr = ImageDraw.Draw(self.rg)
    @staticmethod
    def c(v): return (int(v),)*3 if isinstance(v, (int,float)) else tuple(int(x) for x in v)
    def s(self, *v): return [x*_SS for x in v]
    def box(self, x0, y0, x1, y1, fill=None, line=None, lw=1, r=0, rough=None):
        if x1 < x0 or y1 < y0: return
        k = dict(radius=r*_SS); self.d.rounded_rectangle(self.s(x0,y0,x1,y1), fill=None if fill is None else self.c(fill), outline=None if line is None else self.c(line), width=max(1,round(lw*_SS)), **k)
        if rough is not None: self.dr.rounded_rectangle(self.s(x0,y0,x1,y1), fill=int(rough*255), **k)
    def oval(self, x, y, rx, ry=None, fill=None, line=None, lw=1, rough=None):
        ry = ry or rx; b = self.s(x-rx,y-ry,x+rx,y+ry); self.d.ellipse(b, fill=None if fill is None else self.c(fill), outline=None if line is None else self.c(line), width=max(1,round(lw*_SS)))
        if rough is not None: self.dr.ellipse(b, fill=int(rough*255))
    def poly(self, pts, fill): self.d.polygon([(x*_SS,y*_SS) for x, y in pts], fill=self.c(fill))
    def line(self, pts, fill, lw=1): self.d.line([(x*_SS,y*_SS) for x, y in pts], fill=self.c(fill), width=max(1,round(lw*_SS)), joint='curve')
    def text(self, x, y, t, size, fill=0, face='sans7', anchor='mm', track=0., fit=None):
        """Text with letter spacing `track` (in ems); `fit` shrinks it to a width."""
        from PIL import ImageFont
        import os
        from .decals import ROOT
        path = next(p for p in (q if q.startswith('/') else os.path.join(ROOT, q) for q in _FACES[face]) if os.path.exists(p))
        single = track or (face[:4] == 'mono' and ':' in t)                       # letter by letter; B612 Mono hangs its colon on the left of a full cell
        while True:
            f = ImageFont.truetype(path, max(1,round(size*_SS))); adv = lambda ch: f.getlength(ch)*(.5 if single and ch == ':' else 1)
            W = sum(map(adv, t))+track*size*_SS*(len(t)-1) if single else f.getlength(t)
            if fit is None or W <= fit*_SS or size < 1: break
            size *= .96
        x, y = x*_SS, y*_SS
        if not single: self.d.text((x,y), t, font=f, fill=self.c(fill), anchor=anchor); return
        x -= {'l':0,'m':W/2,'r':W}[anchor[0]]
        for ch in t: self.d.text((x,y), ch, font=f, fill=self.c(fill), anchor='l'+anchor[1]); x += adv(ch)+track*size*_SS
    def small(self, x0, x1, y, n, fill=60, lh=2.2, seed=0, align='l', lw=.7):
        """Lines of print too small to read, drawn as words."""
        R = random.Random(seed*71+n)
        for i in range(n):
            x = x0; end = x1-(R.random()*.35*(x1-x0) if i == n-1 or align == 'm' else R.random()*.08*(x1-x0))
            if align == 'm': k = (x1-end)/2; x += k; end += 0 if k == 0 else -0
            while x < end-1: w = min(end-x, R.uniform(1.5,6.5)); self.line([(x,y+i*lh),(x+w,y+i*lh)], fill, lw); x += w+.9
    def ramp(self, stops, vertical=True):
        """Fill with a gradient: stops = [(position 0..1, colour), ...]."""
        import numpy as np; from PIL import Image, ImageDraw
        n = self.im.size[1 if vertical else 0]; t = np.linspace(0,1,n); a = np.stack([np.interp(t, [s[0] for s in stops], [self.c(s[1])[k] for s in stops]) for k in range(3)], 1)
        a = np.broadcast_to(a[:,None] if vertical else a[None], (*self.im.size[::-1],3)); self.im = Image.fromarray(a.astype('uint8').copy()); self.d = ImageDraw.Draw(self.im)
    def pixels(self, fn):
        """Let fn(array 0..1 float, x, y in finished pixels) repaint everything."""
        import numpy as np; from PIL import Image, ImageDraw
        a = np.asarray(self.im).astype(float)/255; y, x = np.mgrid[0:a.shape[0],0:a.shape[1]]/_SS; self.im = Image.fromarray((np.clip(fn(a,x,y),0,1)*255).astype('uint8')); self.d = ImageDraw.Draw(self.im)
    def barcode(self, x0, y0, x1, y1, fill=20, seed=0):
        R = random.Random(seed); x = x0
        while x < x1: w = R.choice((.5,.5,.9,1.3)); self.box(x,y0,min(x+w,x1),y1,fill); x += w+R.choice((.5,.8,1.1))

def _xray(w, h, mono=False):
    """An ordinary suitcase the way a dual-energy scanner shows it: light passes through, so everything multiplies.
    Organic matter comes out orange, light metal green, steel blue, thick metal nearly black."""
    import numpy as np; from PIL import Image, ImageDraw, ImageFilter
    S = 5; W, H = w*S, h*S; y, x = np.mgrid[0:H,0:W]/S; x, y = x/w*232, y/h*145; out = np.zeros((H,W,3)); K_ = dict(org=(.10,.52,1.55), mix=(1.05,.35,1.0), steel=(1.75,1.05,.35), dense=(2.6,2.3,1.7))
    def add(kind, thick): out[...] += np.asarray(K_[kind])*np.clip(thick,0,None)[...,None]
    def mask(draw, blur=.35): im = Image.new('L',(W,H)); draw(ImageDraw.Draw(im), lambda *p: [q*S*(w/232 if i%2 == 0 else h/145) for i, q in enumerate(p)]); return np.asarray(im.filter(ImageFilter.GaussianBlur(blur*S))).astype(float)/255
    def poly(pts, blur=.35): return mask(lambda d, s: d.polygon(s(*[c for p in pts for c in p]), fill=255), blur)
    def stroke(pts, lw, blur=.25): return mask(lambda d, s: d.line(s(*[c for p in pts for c in p]), fill=255, width=max(1,round(lw*S)), joint='curve'), blur)
    def rr(x0, y0, x1, y1, r, ang=0, soft=.8):                                     # signed distance to a rounded box, turned by ang
        cx, cy = (x0+x1)/2, (y0+y1)/2; a = math.radians(ang); u = (x-cx)*math.cos(a)+(y-cy)*math.sin(a); v = -(x-cx)*math.sin(a)+(y-cy)*math.cos(a)
        qx, qy = np.abs(u)-(x1-x0)/2+r, np.abs(v)-(y1-y0)/2+r; return np.hypot(np.maximum(qx,0),np.maximum(qy,0))+np.minimum(np.maximum(qx,qy),0)-r
    inside = lambda d, s=.6: np.clip(.5-d/s,0,1); shell = lambda d, t, s=.5: inside(d,s)*np.clip((d+t)/s+.5,0,1)
    tubex = lambda d, r: np.sqrt(np.clip(-d/r,0,1))
    n = np.random.default_rng(3); grain = np.asarray(Image.fromarray((n.random((H//6,W//6))*255).astype('uint8')).resize((W,H), Image.BICUBIC)).astype(float)/255
    # the case: shell, zip, wheels, pull-out handle, side handles
    d = rr(24,22,204,126,13); add('org', .16*inside(d)+.50*shell(d,2.6)+.10*shell(np.abs(d+7)-.3,.6)); add('steel', .30*shell(d+1.2,.7))
    zz = rr(29,27,199,121,10); teeth = (np.sin((x+y)*3.4) > 0); add('mix', .55*shell(zz,1.0)*teeth)
    for yy in (52,96): add('steel', .50*inside(np.maximum(np.abs(y-yy)-1.7, np.abs(x-112)-94))+.35*inside(np.maximum(np.abs(np.abs(y-yy)-1.3)-.4, np.abs(x-112)-94)))
    add('org', .5*inside(rr(12,46,20,102,3))); add('steel', .5*inside(np.maximum(np.abs(np.abs(y-74)-22)-1.3, np.abs(x-22)-7)))
    for yy in (34,114): add('dense', .28*inside(np.hypot(x-207,y-yy)-7)); add('org', .8*inside(np.hypot(x-207,y-yy)-7)); add('steel', .8*inside(np.hypot(x-207,y-yy)-2))
    # clothes: soft folds
    for x0,y0,x1,y1,a,t in ((34,30,104,66,2,.30),(40,36,96,60,-3,.24),(108,32,150,70,4,.26),(34,84,92,120,-2,.32),(98,88,150,120,3,.22)): 
        q = rr(x0,y0,x1,y1,8,a); add('org', t*inside(q,3)*(.72+.55*grain)+.10*shell(np.abs((q+4)%7.5-3.7)-.5,1.0)*inside(q,3))
    # a pair of shoes, sole to sole
    for sx, sy, m in ((126,100,1),(131,77,-1)):
        so = [(sx-26,sy-6),(sx-14,sy-7.5),(sx,sy-6),(sx+14,sy-8),(sx+25,sy-5),(sx+28,sy+1),(sx+24,sy+6),(sx+8,sy+7.5),(sx-8,sy+5),(sx-22,sy+6.5),(sx-28,sy+1)]; so = [(a, sy+(b-sy)*m) for a, b in so]
        p = poly(so, .5); add('org', .75*p); add('org', .55*np.clip(p-poly([(sx+(a-sx)*.86,sy+(b-sy)*.72) for a, b in so], .8),0,1)); add('steel', .75*stroke([(sx-16,sy),(sx+2,sy+.8*m)], 2.2))
        for k in range(5): add('steel', .9*inside(np.minimum(np.hypot(x-sx-4-k*3.4,y-sy+2.4),np.hypot(x-sx-4-k*3.4,y-sy-2.4))-.75))
    # sponge bag: bottle, tube, razor, brush, scissors
    q = rr(152,34,196,74,6); add('org', .20*inside(q)+.45*shell(q,1.0)); b = rr(157,39,168,69,3); add('org', .95*tubex(b,5.5)); add('org', .5*inside(rr(159.5,35.5,165.5,39,.8)))
    b = rr(171,40,179,66,2.4); add('org', .75*tubex(b,4)); add('mix', .6*inside(rr(172,66,178,70,.6))); add('org', .7*stroke([(183,40),(184,66)], 2)); add('steel', .9*stroke([(181,41),(186,40.6)], 1.6)); add('org', .8*stroke([(190,38),(188.5,68)], 2.6)); add('org', .5*stroke([(191.5,38),(191,47)], 3.2))
    # travel alarm clock: case, movement, hands at 3:14
    c = np.hypot(x-168,y-100); add('org', .45*inside(c-14)); add('steel', .75*shell(c-14,1.8)+.40*inside(c-5)+.9*inside(c-1.4)); add('mix', .55*inside(rr(159,104,177,111,1)))
    add('dense', .55*stroke([(168,100),(168+6.8*math.cos(math.radians(7)),100+6.8*math.sin(math.radians(7)))], 1.5)); add('dense', .45*stroke([(168,100),(168+10.8*math.cos(math.radians(-6)),100+10.8*math.sin(math.radians(-6)))], .9))
    for k in range(12): add('steel', .7*inside(np.hypot(x-168-11.6*math.cos(k*TAU/12),y-100-11.6*math.sin(k*TAU/12))-.6))
    # book, umbrella, charger with its lead, house keys
    b = rr(42,40,72,62,1,7); add('org', 1.05*inside(b)*(.9+.12*np.sin(y*4))); add('org', .4*shell(b,1.2))
    add('steel', .95*stroke([(46,113),(146,117.5)], 1.7)); 
    for k in range(4): add('steel', .55*stroke([(52,110.5+k*1.7),(118,113.2+k*1.9)], .6))
    add('org', .8*stroke([(146,117.5),(153,117),(156,113),(153,109.5)], 2.6)); b = rr(80,72,95,83,2,-8); add('org', .5*inside(b)); add('steel', .85*inside(rr(83,74,92,81,1,-8))); add('dense', .4*inside(rr(85,75.5,89,79.5,.4,-8)))
    lead = [(95+10*math.cos(t*.9)*(1-t/17)+t*1.1, 74+7*math.sin(t*.9)*(1-t/17)-t*.5) for t in (k*.35 for k in range(40))]; add('steel', .55*stroke(lead, .9))
    r = np.abs(np.hypot(x-60,y-94)-4.2)-.55; add('steel', 1.1*inside(r)); 
    for a_, l in ((18,15),(52,14),(86,12)): e = (60+4*math.cos(math.radians(a_)),94+4*math.sin(math.radians(a_))); f = (e[0]+l*math.cos(math.radians(a_)),e[1]+l*math.sin(math.radians(a_))); add('dense', .55*stroke([e,f], 1.5)); add('dense', .5*inside(np.hypot(x-e[0]-1.5*math.cos(math.radians(a_)),y-e[1]-1.5*math.sin(math.radians(a_)))-2.6)); add('dense', .4*stroke([(f[0]-2,f[1]-2),(f[0]-.4,f[1]+1.6)], 1.2))
    out *= 1+.05*(n.random((H,W,1))-.5)
    if mono: g = np.exp(-out.mean(2)*1.15); a = np.stack([g*.92,g*.97,g],2)
    else: a = np.exp(-out*.92); a = np.concatenate([a[...,:1]*.985,a[...,1:2]*.99,a[...,2:]],2)
    return Image.fromarray((np.clip(a,0,1)*255).astype('uint8')).resize((w*_SS,h*_SS), Image.LANCZOS)

def _artwork():
    """name -> painter(w, h) returning an Ink."""
    A = {}; WHITE, BLACK = (238,237,232), (18,18,20); GOLD = (196,158,84); YEL = (246,190,20)
    def paint(name):
        def deco(fn): A[name] = fn; return fn
        return deco
    # ------------------------------------------------------------------ security
    @paint('xray_a')
    def _(w, h):
        k = Ink(w, h, 255, .12); k.im.paste(_xray(w, h))
        k.box(0,0,w,9,(28,34,40)); k.text(4,4.6,'CX·64', 5.4, (210,220,225), 'mono7', 'lm'); k.text(w/2,4.6,'BAG 000 314   LANE 1', 5.4, (210,220,225), 'mono4'); k.text(w-4,4.6,'03:14', 5.4, (255,196,60), 'mono7', 'rm')
        k.box(0,h-10,w,h,(28,34,40))
        for i, t in enumerate(('B/W','NEG','HI','LO','O2','EDGE','ZOOM')): x = 4+i*32; k.box(x,h-8.4,x+29,h-1.6,(62,74,84) if i != 3 else (190,140,30),r=1); k.text(x+14.5,h-4.9,t,4.6,(225,230,232) if i != 3 else 20,'mono7')
        return k
    @paint('xray_b')
    def _(w, h):
        k = Ink(w, h, (16,20,24), .12); im = _xray(96, 60, True); k.im.paste(im,(4*_SS,14*_SS)); k.box(4,14,100,74,None,(70,84,94),.6); k.box(0,0,w,10,(34,42,50))
        k.text(4,5.2,'SIDE VIEW', 5.2, (200,210,216), 'mono7', 'lm'); k.text(w-4,5.2,'03:14:14', 5.2, (255,196,60), 'mono7', 'rm')
        for i, (a, b, c) in enumerate((('BELT','STOP',(255,90,60)),('BEAM','ON',(255,196,60)),('BAGS','1',(200,210,216)),('OWNER','—',(200,210,216)),('OPER.','AWAY',(200,210,216)))): k.text(104,19+i*11,a,4.6,(120,134,144),'mono4','lm'); k.text(w-4,19+i*11,b,5.2,c,'mono7','rm')
        k.box(4,78,w-4,87,(44,54,62)); k.text(w/2,82.7,'PLEASE LOOK AGAIN',5.2,(120,230,150),'mono7'); return k
    @paint('xray_keys')
    def _(w, h):
        k = Ink(w, h, (118,122,124), .5); k.box(1.5,1.5,w-1.5,h-1.5,(98,102,105),r=2)
        for r in range(3):
            for c in range(9):
                x, y = 5+c*7.6, 5+r*7.4; col = {(0,0):(196,52,40),(0,1):(60,140,70),(0,2):(230,176,40)}.get((r,c),(222,222,216) if (r+c)%4 else (92,120,160)); k.box(x,y,x+6.4,y+6.1,(52,54,56),r=1); k.box(x+.4,y+.2,x+6,y+5.4,col,r=1); k.line([(x+1.8,y+2.9),(x+4.6,y+2.9)],40 if sum(col) > 380 else 230,.7)
        for i, t in enumerate(('FWD','STOP','REV')): k.text(9.6+i*10.6,h-4.6,t,3.4,235,'sans7')
        k.oval(w-15,h/2+9,9.6,fill=(70,73,76)); k.text(w-15,6.2,'CORVANE',4.2,235,'sans7',track=.06); return k
    @paint('brand_cx')
    def _(w, h): k = Ink(w, h, (208,210,206), .4); k.text(3,h/2+.3,'CORVANE',14,(26,48,92),'sans7','lm',fit=w-31); k.box(w-25,5,w-3,h-5,(26,48,92),r=1.6); k.text(w-14,h/2+.3,'CX·64',6.4,240,'sans7',fit=18); return k
    @paint('warn_xray')
    def _(w, h):
        k = Ink(w, h, YEL, .4); k.box(.6,.6,w-.6,h-.6,None,BLACK,.7); c = (w/2,11.6)
        for a in (90,210,330): k.poly([c]+[(c[0]+8.2*math.cos(math.radians(a+d)), c[1]-8.2*math.sin(math.radians(a+d))*-1) for d in range(-30,31,6)], BLACK)
        k.oval(*c,2.7,fill=YEL); k.oval(*c,1.7,fill=BLACK); k.text(w/2,h-4.6,'X-RAYS',5.2,BLACK); return k
    @paint('estop')
    def _(w, h):
        k = Ink(w, h, YEL, .45)
        for i, ch in enumerate('EMERGENCY'): a = math.radians(-164+i*18.5); k.text(w/2+8.9*math.cos(a),h/2+8.9*math.sin(a),ch,3.5,BLACK)
        k.text(w/2,h-3.2,'STOP',4.4,BLACK); return k
    @paint('plate')
    def _(w, h):
        k = Ink(w, h, (176,178,178), .35); k.box(.8,.8,w-.8,h-.8,None,60,.5,1); k.text(3,5,'CORVANE SYSTEMS',3.6,30,'sans7','lm')
        for i, t in enumerate(('TYPE  CX-64','SER.  0000314','230 V  50 Hz  16 A')): k.text(3,10+i*4.2,t,3.2,50,'mono4','lm')
        k.barcode(w-16,18,w-3,25,30,4); return k
    @paint('pinch')
    def _(w, h):
        k = Ink(w, h, YEL, .4); k.poly([(w/2,1.4),(w-1.2,h-2.2),(1.2,h-2.2)],BLACK); k.poly([(w/2,4.4),(w-3.9,h-3.9),(3.9,h-3.9)],YEL); k.oval(9,16.4,2.6,fill=BLACK); k.oval(15,16.4,2.6,fill=BLACK); k.line([(12,8.5),(12,14)],BLACK,1.6); return k
    @paint('md_head')
    def _(w, h):
        k = Ink(w, h, (6,9,8), .1); g = (70,235,120); k.poly([(6,h/2+5),(13,h/2-6),(20,h/2+5)],g); k.text(27,h/2-4.4,'PLEASE WALK THROUGH',6.6,g,'mono7','lm',fit=w-31); k.text(27,h/2+5.2,'TODAY 0 000 001',5.4,(230,160,50),'mono4','lm'); return k
    @paint('divest')
    def _(w, h):
        k = Ink(w, h, (20,40,78), .4); k.text(5,10,'Coats   Laptops   Liquids',9,245,'sans7','lm',fit=w-10); k.line([(5,17.5),(w-5,17.5)],(120,140,176),.5); k.text(5,25,'Please leave everything in the tray.',6.4,(214,222,236),'sans5','lm',fit=w-10); return k
    # ------------------------------------------------------------------ baggage claim
    def figure(k, x, y, s, col, lean=0, sit=False):                               # tiny pictogram person
        k.oval(x+lean*2.2*s,y-6.2*s,1.5*s,fill=col); k.line([(x+lean*1.6*s,y-4.2*s),(x,y)],col,2.2*s)
        k.line([(x,y),(x+(3.4 if sit else 1.4)*s,y+(.3 if sit else 4.6)*s)],col,1.5*s); k.line([(x+3.4*s,y+.3*s),(x+3.6*s,y+4.6*s)] if sit else [(x,y),(x-1.6*s,y+4.6*s)],col,1.4*s); k.line([(x+lean*1.3*s,y-3.6*s),(x+3*s,y-2.2*s)],col,1.1*s)
    def ban(k, x, y, r): k.oval(x,y,r,line=(196,28,24),lw=1.7); a = r*.7; k.line([(x-a,y-a),(x+a,y+a)],(196,28,24),1.6)
    @paint('nosit')
    def _(w, h):
        k = Ink(w, h, (232,232,226), .45); 
        for i in (0,1): x = 13+i*26; figure(k,x-1,h/2+2.0,1.0,BLACK,.4 if i else 0,i == 0); k.line([(x-6,h/2+7.2),(x+6,h/2+7.2)],BLACK,1.2); ban(k,x,h/2,10.6)
        return k
    @paint('alike')
    def _(w, h): k = Ink(w, h, YEL, .4); k.text(5,10.5,'Many bags look alike.',9.6,BLACK,'sans7','lm',fit=w-10); k.text(5,22.5,'Please make sure that this one is yours.',6.2,(40,36,24),'sans5','lm',fit=w-10); return k
    # ------------------------------------------------------------------ bottles
    def bottle_label(bg, ink, foil, name, sub, foot, face='serif7', band=None, crest=None, size=8, rough=.6, track=0):
        def f(w, h):
            k = Ink(w, h, bg, rough); k.box(1.4,1.4,w-1.4,h-1.4,None,foil,.6); y = h*.30
            if crest: crest(k, w/2, h*.20); y = h*.45
            if band: k.box(0,h*.58,w,h*.74,band,rough=.3)
            k.text(w/2,y,name[0],size,ink,face,track=track,fit=w-5)
            if len(name) > 1: k.text(w/2,y+size*.98,name[1],size,ink,face,track=track,fit=w-5)
            k.text(w/2,h*.665,sub,4.0,foil if band else ink,'sans7',track=.08,fit=w-6); k.text(w/2,h*.82,foot,3.2,ink,'serif',fit=w-6); k.small(6,w-6,h-4.6,2,ink,1.7,len(name[0]),'m',.45); return k
        return f
    def crown(col): return lambda k, x, y: (k.poly([(x-5,y+2.6),(x-6,y-3),(x-2.6,y),(x,y-4),(x+2.6,y),(x+6,y-3),(x+5,y+2.6)],col), k.box(x-5,y+3.2,x+5,y+4.4,col))
    def stag(col): return lambda k, x, y: ([k.line([(x,y+4),(x+s*2,y),(x+s*2.4,y-4)],col,.9) or k.line([(x+s*2,y),(x+s*5,y-3.4)],col,.8) for s in (-1,1)], k.poly([(x-1.6,y+1.4),(x+1.6,y+1.4),(x,y+6.4)],col))
    def sun(col): return lambda k, x, y: ([k.line([(x+3.6*math.cos(a),y+3.6*math.sin(a)),(x+6*math.cos(a),y+6*math.sin(a))],col,.7) for a in (i*TAU/12 for i in range(12))], k.oval(x,y,2.8,fill=col))
    A['lb_whisky'] = bottle_label((232,222,196),(44,26,16),(150,104,40),('Hollowmere',),'AGED 12 YEARS','Blended Highland Whisky',band=(92,20,22),crest=stag((92,20,22)),size=8.6)
    A['lb_malt'] = bottle_label((24,34,44),(226,214,184),(186,146,74),('INVERNAUGHT',),'SINGLE MALT  18','matured where nobody was looking',track=.04,size=6.6,rough=.5,crest=crown((186,146,74)))
    A['lb_cognac'] = bottle_label((238,230,206),(60,34,14),(172,128,54),('Demainville',),'COGNAC  X.O.','for tomorrow',face='serifi',size=9)
    A['lb_rum'] = bottle_label((186,60,30),(252,236,200),(240,196,96),('SIETE','HORAS'),'RON AÑEJO','siete horas de retraso',size=9,face='sans7',rough=.45)
    A['lb_wine'] = bottle_label((236,232,220),(40,30,30),(110,24,36),("Domaine",'de l’Escale'),'1994','Appellation Transit Contrôlée',face='serifi',size=7.6)
    @paint('lb_vodka')
    def _(w, h):
        k = Ink(w, h, (206,218,226), .35); k.box(0,h*.62,w,h,(18,46,104)); k.oval(w/2,h*.62,11,fill=(238,242,246)); k.oval(w/2+4.6,h*.62-3,9.4,fill=(206,218,226)); k.box(w/2-14,h*.62+.0,w/2+14,h,(18,46,104))
        k.text(w/2,8,'NATT',10.5,(18,46,104),'sans7',track=.10,fit=w-5); k.text(w/2,17.5,'VAKT',10.5,(18,46,104),'sans7',track=.10,fit=w-5); k.text(w/2,h*.76,'VODKA',6,235,'sans5',track=.22); k.text(w/2,h*.88,'40% VOL   1 L',3.6,(180,200,226),'sans5'); return k
    @paint('lb_gin')
    def _(w, h):
        k = Ink(w, h, (240,240,228), .6); R = random.Random(2)
        for i in range(26):
            a = R.uniform(0,TAU); x, y = w/2+(w/2-3)*math.cos(a), h/2+(h/2-3)*math.sin(a); k.oval(x,y,R.uniform(1.6,3),R.uniform(.7,1.3),fill=R.choice(((52,104,70),(86,140,92),(40,80,60))))
            if i%4 == 0: k.oval(x,y,1.5,fill=(60,60,110))
        k.box(5,10,w-5,h-10,(240,240,228),(52,104,70),.6); k.text(w/2,h*.38,'Elsewhere',7.6,(28,60,44),'serifi',fit=w-13); k.text(w/2,h*.55,'DRY GIN',5,(28,60,44),'sans7',track=.12); k.small(10,w-10,h*.66,2,80,1.9,3,'m',.45); return k
    def small_label(bg, ink, a, b, face='serif', rough=.35, size=8):
        def f(w, h):
            k = Ink(w, h, bg, rough); k.box(.9,.9,w-.9,h-.9,None,ink,.45); k.text(w/2,h*.40,a,min(size,h*.52),ink,face,track=.04,fit=w-4); k.text(w/2,h*.76,b,2.9,ink,'sans5',track=.08,fit=w-5); return k
        return f
    A['fl_a'] = small_label((22,18,30),(222,186,112),'NOCTUELLE','EAU DE NUIT'); A['fl_c'] = small_label((246,232,226),(140,50,60),'solace','EAU DE PARFUM','serifi',size=9)
    A['fl_d'] = small_label((236,232,222),(20,20,22),'3.14','EXTRAIT','sans7',size=11); A['fl_e'] = small_label((236,226,196),(28,70,44),'Vesperine','PARIS  LIMA  OSLO','serifi',size=8)
    @paint('fl_b')
    def _(w, h): k = Ink(w, h, (196,200,202), .25); k.text(w/2,h*.34,'AUREL',6,(24,28,36),'sans7',track=.10,fit=w-4); k.text(w/2,h*.55,'VANE',6,(24,28,36),'sans7',track=.10,fit=w-4); k.line([(6,h*.70),(w-6,h*.70)],60,.4); k.text(w/2,h*.82,'POUR L’ABSENT',2.6,50,'sans5',fit=w-4); return k
    # ------------------------------------------------------------------ cartons: the left tenth is wrapped round the sides, the top strip over the lid
    def box_art(bg, ink, foil, name, sub, motif=None, face='serif', size=8, rough=.4):
        def f(w, h):
            k = Ink(w, h, bg, rough)
            if motif: motif(k, w/2, h*.36)
            k.box(w*.14,h*.09,w*.96,h*.95,None,foil,.5); k.text(w*.55,h*.68,name,size,ink,face,track=.03,fit=w*.74); k.text(w*.55,h*.80,sub,2.9,foil,'sans5',track=.08,fit=w*.7); return k
        return f
    def moon(k, x, y): k.oval(x+1.5,y,8,fill=(222,186,112),rough=.2); k.oval(x+5,y-2,7.4,fill=(26,22,44))
    def rays(k, x, y): [k.poly([(x+1,y),(x+1+14*math.cos(a),y+14*math.sin(a)),(x+1+14*math.cos(a+.13),y+14*math.sin(a+.13))],(236,170,110)) for a in (i*TAU/16 for i in range(16))]; k.oval(x+1,y,5.4,fill=(214,92,84))
    def bars(k, x, y): [k.box(x-8+i*4,y-10+abs(i-2)*2.4,x-6+i*4,y+10-abs(i-2)*2.4,(150,186,214)) for i in range(5)]
    def rose(k, x, y): [k.oval(x+1+r*math.cos(i*2.4)*.55,y+r*math.sin(i*2.4)*.55,8-r*.7,fill=(150+r*9,30+r*6,56+r*6)) for i, r in enumerate((0,2,3.4,4.8,6,7.2,8.2))]
    A['ct_noct'] = box_art((26,22,44),(226,196,130),(196,158,84),'NOCTUELLE','EAU DE NUIT  50 ml',moon); A['ct_vane'] = box_art((28,52,86),(226,234,240),(150,186,214),'AUREL VANE','POUR L’ABSENT',bars,'sans7',7)
    A['ct_sol'] = box_art((244,222,206),(130,46,50),(180,110,90),'solace','EAU DE PARFUM',rays,'serifi',10,.55); A['ct_rose'] = box_art((236,226,224),(110,24,46),(170,110,110),'Nowhere','ROSE  75 ml',rose,'serifi',9,.55)
    @paint('ct_malt')
    def _(w, h): k = Ink(w, h, (30,42,52), .4); crown(GOLD)(k,w*.55,12); k.text(w*.55,24,'INVER',6.4,(230,220,192),'serif7',fit=w*.74); k.text(w*.55,30.4,'NAUGHT',6.4,(230,220,192),'serif7',fit=w*.74); k.box(0,36,w,46,(120,30,30)); k.text(w*.55,41.2,'18',9,(236,206,130),'serif7'); k.text(w*.55,50,'SINGLE MALT',3,GOLD,'sans5',fit=w*.74); k.small(8,w-4,54,2,(150,156,160),1.8,2,'m',.4); return k
    @paint('ct_choc')
    def _(w, h):
        k = Ink(w, h, (74,40,28), .35); k.box(w*.13,3,w-3,h-3,None,GOLD,.6); k.text(w*.55,h*.36,'Maison Halden',7.4,(236,214,170),'serifi',fit=w*.7); k.text(w*.55,h*.56,'ASSORTMENT',3.2,GOLD,'sans5',track=.14)
        for i in range(6): x = w*.24+i*6.6; k.oval(x,h*.77,2.5,fill=(116,68,44)); k.oval(x-.5,h*.75,1.1,fill=(170,116,80))
        return k
    @paint('ct_tea')
    def _(w, h): k = Ink(w, h, (150,34,32), .35); k.box(0,h*.30,w,h*.70,(238,226,194)); k.text(w*.55,h*.43,'Last Call',7,(120,24,24),'serifi',fit=w*.76); k.text(w*.55,h*.59,'BREAKFAST TEA',3,(60,40,30),'sans7',fit=w*.74); k.text(w*.55,h*.15,'No. 4',5,(238,206,130),'serif7'); k.small(8,w-5,h*.80,3,(236,200,170),2.0,5,'m',.45); return k
    @paint('ct_mint')
    def _(w, h): k = Ink(w, h, (226,240,236), .3); k.box(0,0,w,h*.34,(20,110,104)); k.poly([(0,h*.34),(w,h*.34),(w,h*.42),(0,h*.60)],(20,110,104)); k.text(w*.55,h*.22,'CLEARWAY',7,245,'sans7',track=.04,fit=w*.76); k.text(w*.55,h*.76,'peppermints',6,(20,110,104),'sans5',fit=w*.7); return k
    # ------------------------------------------------------------------ shop: prices, headers, screens
    def rail(seed):
        def f(w, h):
            k = Ink(w, h, (206,208,206), .4); R = random.Random(seed); x = 2
            while x < w-15:
                tw = 15; red = R.random() < .22; k.box(x,.8,x+tw,h-.8,(196,34,30) if red else 246,r=.4); c = 250 if red else 25; k.text(x+tw/2,h/2-1,R.choice(('31.40','89.00','24.50','62.00','18.90','3.14')),5.4,c,'sans7',fit=tw-2.4); k.small(x+1.6,x+tw-1.6,h-2.4,1,c,2,int(x),lw=.4); x += tw+R.choice((3,4,9,12))
            return k
        return f
    A['price_a'], A['price_b'] = rail(1), rail(7)
    @paint('price_card')
    def _(w, h): k = Ink(w, h, (196,30,28), .4); k.text(w/2,8.4,'2 FOR 1',9.4,250,'sans7',fit=w-5); k.line([(4,14.2),(w-4,14.2)],(240,170,160),.5); k.text(w/2,18.8,'while you last',5,(255,226,220),'sans5',fit=w-6); return k
    @paint('till')
    def _(w, h): k = Ink(w, h, (238,238,232), .5); k.text(w/2,11,'This till is closed.',8.2,BLACK,'sans7',fit=w-7); k.text(w/2,22,'Please continue to the next one.',5.2,60,'sans5',fit=w-7); return k
    def header(t, col):
        def f(w, h):
            k = Ink(w, h, 0, .3); k.ramp([(0,[c*.90 for c in col]),(.5,col),(1,[c*.86 for c in col])]); k.text(w/2,h/2+.3,t,13,(58,40,24),'light',track=.42); return k
        return f
    A['hdr_spirits'], A['hdr_parfum'] = header('SPIRITS',(255,226,184)), header('PARFUM',(255,220,198))
    @paint('tester')
    def _(w, h): k = Ink(w, h, (244,242,236), .6); k.text(w/2,h*.36,'TESTER',5.4,BLACK,'sans7',track=.08,fit=w-4); k.text(w/2,h*.74,'please remember this one',2.8,80,'serifi',fit=w-3); return k
    @paint('promo')
    def _(w, h):                                                                  # night perfume: a lit window high in a dark blue haze
        k = Ink(w, h, 0, .2); import numpy as np
        def sky(a, x, y):
            g = np.exp(-(((x-w*.5)/34)**2+((y-h*.44)/40)**2)); t = y/h; out = np.stack([.035+.10*t+.95*g**1.5, .045+.05*t+.52*g**1.6, .12+.08*t+.24*g], 2); return out+(np.random.default_rng(1).random(x.shape)[...,None]-.5)*.02
        k.pixels(sky); m = (w*.5,h*.44); k.oval(m[0],m[1],19,fill=(255,218,150)); k.oval(m[0]+6.5,m[1]-4.2,17.6,fill=(34,18,34)); k.pixels(lambda a, x, y: a*.90+.16*np.clip(1-np.hypot(x-m[0]+8,y-m[1]-5)/46,0,1)[...,None]**1.6*np.array([1,.62,.34]))
        k.poly([(0,h),(0,h*.80),(w*.2,h*.77),(w*.45,h*.785),(w*.7,h*.76),(w,h*.79),(w,h)],(8,8,18)); k.text(w/2,16,'NOCTUELLE',14,(252,226,170),'serif',track=.10,fit=w-14); k.text(w/2,h-19,'for those still travelling',7,(226,200,170),'serifi',fit=w-14); k.text(w/2,h-9,'EAU DE NUIT',3.8,(170,140,110),'sans5',track=.3); return k
    @paint('pos')
    def _(w, h):
        k = Ink(w, h, (28,42,58), .12); k.box(0,0,w,8,(16,24,34)); k.text(3,4.2,'TILL 4',4.6,220,'sans7','lm'); k.text(w-3,4.2,'03:14',4.6,(255,196,60),'mono7','rm'); k.box(3,11,w*.58,h-3,(232,236,238),r=1); k.small(5,w*.54,15,4,110,3.2,8,lw=.7); k.text(5,h-14,'TOTAL',4,60,'sans7','lm'); k.text(w*.55,h-8,'0.00',9,20,'mono7','rm')
        for r in range(4):
            for c in range(2): x, y = w*.62+c*13, 11+r*8.6; k.box(x,y,x+11.6,y+7.2,((60,120,84),(170,60,50),(70,96,126),(70,96,126))[(r*2+c)%4],r=1)
        return k
    @paint('pinpad')
    def _(w, h):
        k = Ink(w, h, (24,25,28), .4); k.box(3,3,w-3,14,(150,176,160),r=.6,rough=.1); k.text(w/2,6.8,'PLEASE',3.6,30,'mono7'); k.text(w/2,10.8,'REMOVE',3.6,30,'mono7')
        for r in range(4):
            for c in range(3): x, y = 4+c*6.4, 17+r*5.2; k.box(x,y,x+5.2,y+4,(200,202,200) if r < 3 else ((190,50,40),(224,180,50),(60,140,70))[c],r=.8)
        return k
    @paint('keys')
    def _(w, h):
        k = Ink(w, h, (26,27,30), .5)
        for r in range(5):
            x = 2+r*.5
            while x < w-4: cw = 12 if (r == 4 and 16 < x < 30) else 3.5; k.box(x,1.8+r*4.6,min(x+cw,w-2),5.6+r*4.6,(58,60,64),r=.6); k.oval(x+1.5,3.4+r*4.6,.45,fill=190); x += cw+.7
        return k
    # ------------------------------------------------------------------ lounge
    @paint('shade')
    def _(w, h):                                                                  # linen lit from inside: brightest at the bulb, wires at the rims
        import numpy as np; k = Ink(w, h, 0, .9); R = np.random.default_rng(5); tx, ty = R.random((1,w*_SS)), R.random((h*_SS,1))
        def f(a, x, y): t = y/h; g = .40+.60*np.exp(-((t-.56)/.34)**2); g = g*(1+.10*(tx-.5)+.12*(ty-.5)+.05*np.sin(x*TAU*1.5)+.04*np.sin(y*TAU*1.5)); rim = np.clip(1-np.minimum(y,h-y)/1.4,0,1); g = g*(1-.55*rim); return np.stack([g, g**1.35*.76, g**1.9*.46], 2)
        k.pixels(f); return k
    @paint('piano_name')
    def _(w, h): k = Ink(w, h, (22,24,27), .08); k.text(w/2,h/2,'Nachtigal & Sohn',10.5,(214,176,96),'serif7',fit=w-6); return k
    @paint('menu')
    def _(w, h): k = Ink(w, h, (40,22,26), .6); k.box(2,2,w-2,h-2,None,GOLD,.4); k.text(w/2,8,'MERIDIAN',4.6,(236,210,150),'serif7',track=.06,fit=w-6); k.text(w/2,13,'the last hour',3.4,(210,186,140),'serifi'); k.small(6,w-6,19,8,(200,180,150),2.4,6,'m',.5); return k
    @paint('score')
    def _(w, h):                                                                  # the tune the terminal hums; its last bars were never written down
        k = Ink(w, h, (236,228,206), .8); ink = (34,28,26); m = w/2
        k.pixels(lambda a, x, y: a*(1-.20*2.718**(-((x-m)/2.6)**2))[...,None])
        k.text(m/2,5.2,'Layover',6.4,ink,'serifi'); k.text(4,10.4,'for one hand',2.6,ink,'serifi','lm'); k.text(m-4,10.4,'Meridian No. 5',2.3,ink,'serif','rm')
        sys_y = [(0,15.5),(0,26.5),(0,37.5),(0,48.5),(1,6.5),(1,17.5),(1,28.5),(1,39.5),(1,50.5)]; n = 0
        for i, (side, y) in enumerate(sys_y):
            x0, x1 = side*m+4, side*m+m-4
            for l in range(5): k.line([(x0,y+l*1.15),(x1,y+l*1.15)],(96,88,80),.16)
            for b in range(4): k.line([(x0+(x1-x0)*b/3,y),(x0+(x1-x0)*b/3,y+4.6)],(70,62,56),.22)
            k.line([(x0+1.2,y+5.4),(x0+1.7,y-.8),(x0+2.3,y+.4),(x0+1.0,y+3.0),(x0+2.4,y+3.4)],ink,.34)
        # written out four times: whole, then without the notes it cannot recall, then in pieces, then hardly at all
        R = random.Random(6); keep = lambda turn, lost: (True, not lost, not lost and R.random() < .62, not lost and R.random() < .16)[turn]
        for turn in range(4):
            for beat, deg, dur, lost in _TUNE:
                bar = turn*8+beat//3; i = bar//3
                if i >= len(sys_y) or not keep(turn, lost): continue
                side, y = sys_y[i]; x0, x1 = side*m+4, side*m+m-4; w3 = (x1-x0)/3; x = x0+w3*(bar%3)+(3.4 if bar%3 == 0 else 1.6)+(w3-(3.6 if bar%3 == 0 else 2.2))*(beat%3)/3; yy = y+4.6-deg*.575
                k.oval(x,yy,.92,.64,fill=ink if dur < 2 else (236,228,206),line=ink,lw=.26); up = -1 if deg < 4 else 1; sx = x+(.80 if up < 0 else -.80); k.line([(sx,yy),(sx,yy+up*3.7)],ink,.26)
                if dur == 3: k.oval(x+1.7,yy-.3,.28,fill=ink)
                if deg < -1: k.line([(x-1.5,y+5.75),(x+1.5,y+5.75)],ink,.18)
        k.text(m+m-5,58.6,'—',3,ink,'serif'); return k
    @paint('form')
    def _(w, h):
        k = Ink(w, h, (240,239,232), .7); k.text(3,4,'Shift log',3.4,BLACK,'sans7','lm'); k.text(w-3,4.1,'03:14',2.6,BLACK,'mono4','rm')
        for i in range(9): y = 8.5+i*3.4; k.line([(3,y+1.4),(w-3,y+1.4)],(170,172,170),.2); k.text(3,y,('03:14','03:14','03:14','03:14','03:14','03:14','','','')[i],1.9,(40,50,110),'mono4','lm'); (i < 6) and k.small(10,w-5-(i*5)%9,y,1,(50,60,130),2,i,lw=.35)
        return k
    # ------------------------------------------------------------------ circulation
    @paint('back5')
    def _(w, h): k = Ink(w, h, (244,243,238), .5); k.box(1,1,w-1,h-1,None,(24,40,72),.5,1); k.text(w/2,h*.36,'Back in 5 minutes',8,(24,40,72),'sans7',fit=w-8); k.text(w/2,h*.70,'since 3:14',5.4,(90,100,116),'sans5'); return k
    @paint('hdr_info')
    def _(w, h): k = Ink(w, h, (255,190,20), .3); k.text(w/2,h/2+.3,'Information',12.5,BLACK,'sans7',fit=w-14); return k
    @paint('kiosk')
    def _(w, h):
        k = Ink(w, h, 0, .1); k.ramp([(0,(22,52,98)),(1,(12,28,60))]); k.text(6,9,'03:14',7.6,(255,204,80),'mono7','lm'); k.text(w-6,9,'EN',6,230,'sans7','rm'); k.line([(6,16),(w-6,16)],(70,104,156),.5)
        k.text(6,32,'Welcome',13.5,250,'sans7','lm'); k.text(6,46,'back.',13.5,250,'sans7','lm'); k.text(6,60,'Scan your passport, or',6.2,(200,214,236),'sans5','lm',fit=w-12); k.text(6,68,'tell us who you were.',6.2,(200,214,236),'sans5','lm',fit=w-12)
        k.box(26,76,w-26,104,(240,244,248),r=2); k.box(31,80,47,100,(120,28,40),r=1); k.oval(39,88,4,line=(236,200,120),lw=.7); k.line([(35.5,95.5),(42.5,95.5)],(236,200,120),.7); k.line([(53,90),(68,90)],(22,52,98),1.6); k.poly([(66,86.5),(71.5,90),(66,93.5)],(22,52,98))
        for i, (t, c) in enumerate((('Check in',(255,196,40)),('I have a bag',(226,232,240)),('I have already left',(226,232,240)))): y = 111+i*14.5; k.box(6,y,w-6,y+12,c,r=2); k.text(10,y+6.2,t,6.4,(16,26,48),'sans7','lm',fit=w-24); k.poly([(w-12.5,y+3.4),(w-9.4,y+6),(w-12.5,y+8.6)],(16,26,48))
        return k
    @paint('kiosk_slots')
    def _(w, h):
        k = Ink(w, h, (196,198,196), .4)
        for i, t in enumerate(('Boarding pass','Passport')): x = 3+i*(w/2); k.text(x,6,t,4.6,(24,40,72),'sans7','lm',fit=w/2-6); k.box(x,11,x+w/2-7,14.6,(12,12,14),r=.8)
        k.box(3,18.6,18,25.4,250,(24,40,72),.4,.5); k.barcode(5,20,16,24,30,9); k.poly([(24,18),(30,18),(27,14.8)][::-1],(24,40,72)); k.box(w/2+3,18.6,w/2+13,25.6,(110,26,38),r=.6); k.oval(w/2+8,21.6,1.6,line=(236,200,120),lw=.4); return k
    @paint('info_i')
    def _(w, h): k = Ink(w, h, (255,190,20), .3); k.oval(w/2,10.5,4,fill=BLACK); k.box(w/2-3.4,17,w/2+3.4,h-7,BLACK,r=.6); k.box(w/2-6.4,17,w/2,20.6,BLACK); k.box(w/2-7.4,h-10.4,w/2+7.4,h-6.6,BLACK); return k
    @paint('directory')
    def _(w, h):                                                                  # a floor plan that returns to itself; you are here, and here
        k = Ink(w, h, (32,36,42), .15); k.box(0,0,w,20,(255,190,20)); k.text(6,10.4,'Directory',11,BLACK,'sans7','lm'); k.text(w-6,10.4,'3:14',8,BLACK,'mono7','rm'); g = (196,202,206)
        for i in range(5):
            y = 34+i*17; k.box(16,y-3.2,w-16,y+3.2,(86,96,106),r=3); [k.box(x,y-7,x+4,y-3.6,(120,132,142)) or k.box(x+4,y+3.6,x+8,y+7,(120,132,142)) for x in range(22,w-26,12)]
            if i < 4: [k.box(x,y+3,x+4.4,y+14,(86,96,106)) for x in ((30,72) if i%2 else (46,88))]
        for x, y in ((38,34),(82,68),(60,102)): k.oval(x,y,5.6,fill=(210,44,36)); k.oval(x,y,2,fill=250)
        k.text(6,117,'You are here',6.4,(255,120,100),'sans7','lm')
        for i, (a, b) in enumerate((('Gates 1 – 98','→'),('Gates 98 – 1','←'),('Baggage claim','↓'),('Security','→'),('Meridian Lounge','↑'),('Duty free','→'),('Exit','·'))): y = 129+i*10.6; k.line([(6,y-5.3),(w-6,y-5.3)],(70,78,86),.4); k.text(6,y,a,6.2,g if i < 6 else (130,138,144),'sans5','lm',fit=w-26); _arrow(k,w-11,y,b,(255,190,20))
        return k
    @paint('handrail')
    def _(w, h):
        k = Ink(w, h, (30,76,150), .4)
        for i in range(3): x = 11+i*25; k.oval(x,h/2,8.8,fill=(24,64,132),line=230,lw=.7); figure(k,x-1,h/2+1.8,.86,245,.1*i); k.line([(x+3.4,h/2-1),(x+5.4,h/2-1.6)] if i != 1 else [(x-6,h/2+6.4),(x+6,h/2+6.4)],245,.9)
        return k
    @paint('hazard')
    def _(w, h): k = Ink(w, h, YEL, .5); [k.poly([(x,h),(x+8,h),(x+8+h,0),(x+h,0)],BLACK) for x in range(-16,w+16,16)]; return k
    @paint('reader')
    def _(w, h): k = Ink(w, h, (30,31,34), .35); k.box(2,2,w-2,h-2,(40,42,46),r=2); [k.oval(w/2-3,14,3+i*2.6,line=150,lw=.7) for i in range(3)]; k.box(2,6,w/2-3,24,(40,42,46)); k.box(4,9,9,19,(200,204,206),r=.6); k.box(5,27,w-5,29.4,(230,40,30),r=.6); k.text(w/2,32.6,'STAFF',3.4,170,'sans7'); return k
    @paint('door_auth')
    def _(w, h): k = Ink(w, h, (236,236,230), .4); k.box(0,0,7,h,(196,28,24)); k.text(11,9,'Authorised persons only',7,BLACK,'sans7','lm',fit=w-15); k.text(11,18,'You are not expected.',5.6,70,'sans5','lm',fit=w-15); return k
    @paint('door_alarm')
    def _(w, h): k = Ink(w, h, YEL, .4); k.box(1,1,w-1,h-1,None,BLACK,.7); k.text(w/2,10,'This door is alarmed.',6.4,BLACK,'sans7',fit=w-7); k.text(w/2,19,'Please be patient',5.4,(40,34,20),'sans5',fit=w-9); k.text(w/2,26,'with it.',5.4,(40,34,20),'sans5'); return k
    @paint('push')
    def _(w, h): k = Ink(w, h, (190,192,190), .3); k.text(w/2,h/2+.2,'PUSH',7,30,'sans7',track=.1); return k
    return A

def _arrow(k, x, y, d, col):
    """Arrows are drawn, not typed: the repo's fonts do not carry them."""
    v = {'→':(1,0),'←':(-1,0),'↑':(0,-1),'↓':(0,1)}.get(d)
    if not v: k.box(x-3,y-.5,x+3,y+.5,col); return
    a, b = v; k.line([(x-3.4*a,y-3.4*b),(x+2*a,y+2*b)],col,1.1); k.poly([(x+4*a,y+4*b),(x+1.2*a-2.6*b,y+1.2*b-2.6*a),(x+1.2*a+2.6*b,y+1.2*b+2.6*a)],col)

def paint_sheet(path):
    """Paint `path` (albedo, 512 x 512 sRGB) and its `_r` twin (roughness)."""
    from PIL import Image, ImageFilter
    A = _artwork(); missing = set(RECT)-set(A)
    if missing: raise KeyError(f'no painter for {sorted(missing)}')
    sheet, rough = Image.new('RGB', (512,512), (90,90,90)), Image.new('L', (512,512), 115)
    for name, (x0,y0,x1,y1) in RECT.items():
        k = A[name](*_DRAWN.get(name, (x1-x0, y1-y0)))
        for src, dst in ((k.im.filter(ImageFilter.UnsharpMask(_SS*.5, 45, 0)), sheet), (k.rg, rough)):
            im = src.resize((x1-x0,y1-y0), Image.LANCZOS); dst.paste(im.resize((x1-x0+2,y1-y0+2), Image.NEAREST), (x0-1,y0-1)); dst.paste(im, (x0,y0))     # one pixel of bleed
    sheet.save(path); rough.save(path[:-4]+'_r.png')

if __name__ == '__main__':
    import os, sys
    paint_sheet(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'decals', 'equip.png'))
