"""Small and medium instanced props: seating, counters, barriers, luggage, clutter, plants and fixtures.

Every prop is one joined mesh, front towards -Y, built from the kit plus the helpers below for things that are soft,
bent or printed. Printed surfaces use the `small` quadrant of the decal atlas. ART is the single table of rectangles:
the props read their UVs from it and the painter at the end of this file fills the same rectangles.
Repaint with   cd pipeline && blpy -m kit.props_small   and then rebuild the atlas with   blpy pipeline/kit/decals.py
"""
import math, random
from . import core as K                                         # first: importing bpy is what makes mathutils available
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree
from .decals import duv
from .registry import prop

# Artwork in the 512 px quadrant: name -> (x, y, w, h), origin top-left, 2 px of bleed around each.
ART = {
    'news':(2,2,204,152), 'bpass':(210,2,188,78), 'notice':(402,2,90,62), 'push':(402,68,32,12), 'sleeve':(210,84,168,42), 'keys':(382,84,124,42),
    'trolley':(2,158,140,68), 'route':(146,158,54,36), 'exit':(210,130,164,72), 'mon_a':(378,130,132,80), 'payhead':(146,206,140,28), 'mon_b':(2,230,132,80),
    'phone':(138,238,48,98), 'paycard':(190,238,68,90), 'keypad':(262,249,54,68), 'water':(290,214,124,31), 'mag':(418,214,92,122), 'extlabel':(320,249,54,66),
    'warn':(378,249,30,54), 'gauge':(390,307,24,24), 'assist':(2,314,76,18), 'asset':(82,314,46,18), 'nametag':(288,321,28,42), 'bin_plastic':(320,319,66,42),
    'bin_waste':(218,332,66,42), 'bin_paper':(148,454,66,42), 'bagtag':(2,340,30,116), 'book':(36,340,76,110), 'wet':(116,340,76,110), 'dial':(196,378,64,64),
    'lcd':(264,378,54,16), 'heavy':(322,365,44,24), 'chem_a':(390,340,32,42), 'chem_b':(364,439,32,42), 'charge':(268,398,40,52), 'hotel':(312,398,46,46),
    'isa':(362,393,42,42), 'coffee':(400,439,36,36), 'passport':(218,446,46,62), 'socket':(318,448,42,42), 'extsign':(268,454,46,46), 'fragile':(76,454,68,36),
    'oos':(2,460,70,48), 'toywin':(76,500,64,10), 'digits':(144,500,28,10),
}
def art(name, x0=0, y0=0, x1=1, y1=1):
    """Atlas UV rectangle of a piece of artwork, or of a fraction of it (fractions run right and down)."""
    x, y, w, h = ART[name]
    return duv('small', x+w*x0, y+h*y0, x+w*x1, y+h*y1)

# ================================================================== helpers
def _run(stations):
    """Cumulative mean distance between consecutive lists of points: a UV coordinate in metres."""
    out = [0.0]
    for a, b in zip(stations, stations[1:]): out.append(out[-1]+sum((Vector(q)-Vector(p)).length for p, q in zip(a, b))/len(a))
    return out

def _steps(n): return [i/n for i in range(n+1)] if isinstance(n, int) else list(n)

def patch(us, vs, fn, mat, uv=None, sharp=40, flip=False, weld=False, name='patch'):
    """Surface fn(u,v) on a grid; us and vs are cell counts or explicit parameters. The front faces along du x dv.
    UVs follow the surface in metres unless uv gives an atlas rectangle to fill."""
    us, vs = _steps(us), _steps(vs); P = [[Vector(fn(u, v)) for u in us] for v in vs]; n = len(us)
    if uv: S = [uv[0]+(uv[2]-uv[0])*(u-us[0])/(us[-1]-us[0]) for u in us]; T = [uv[1]+(uv[3]-uv[1])*(v-vs[0])/(vs[-1]-vs[0]) for v in vs]
    else: S = _run([[r[i] for r in P] for i in range(n)]); T = _run(P)
    F, U = [], []
    for j in range(len(vs)-1):
        for i in range(n-1):
            q = [(i, j), (i+1, j), (i+1, j+1), (i, j+1)]
            if flip: q.reverse()
            F.append([b*n+a for a, b in q]); U.append([(S[a], T[b]) for a, b in q])
    o = K.from_data([p for r in P for p in r], F, mat, U, name, sharp=sharp)
    return K.shade(K.weld(o), sharp) if weld else o

def sheet(us, vs, fn, mat, back='paper', uv=None, sharp=80, t=.0004):
    """Thin double-sided sheet: patch() plus a back t below it. Both sides are cut along the same diagonals, so a twisted
    page never pokes through itself."""
    us, vs = _steps(us), _steps(vs); a = patch(us, vs, fn, mat, uv, sharp); bm = K.bmesh.new(); bm.from_mesh(a.data)
    K.bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='FIXED'); bm.to_mesh(a.data); bm.free(); K.shade(a, sharp); b = K.copy(a); N = [v.normal.copy() for v in b.data.vertices]
    for v, n in zip(b.data.vertices, N): v.co -= n*t
    b.data.flip_normals(); K.set_mat(b, back)
    if back not in ('decal', 'decal_emit'): K.uv_box(b)         # an atlas back keeps the artwork's UVs
    return K.join([a, b])

def slim(o, ratio, sharp=100):
    """Fewer triangles for cloth: edge collapse spends them where the folds are instead of evenly along a grid. Open edges
    stay exactly as they are, so that whatever is sewn to them still fits."""
    bm = K.bmesh.new(); bm.from_mesh(o.data); inner = [v.index for v in bm.verts if not v.is_boundary]; bm.free(); o.vertex_groups.new(name='inner').add(inner, 1, 'REPLACE')
    m = o.modifiers.new('slim', 'DECIMATE'); m.ratio = ratio; m.use_collapse_triangulate = True; m.vertex_group = 'inner'; K.apply(o); o.vertex_groups.clear(); return K.shade(o, sharp)

def outward(o, sharp=None):
    bm = K.bmesh.new(); bm.from_mesh(o.data); K.bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); o.data.update()
    return K.shade(o, sharp) if sharp else o

def loft(rings, mat, caps=(1, 1), sharp=40, uv=None, name='loft'):
    """Skin a list of closed, equally long point rings; caps closes the first and last ring."""
    n = len(rings[0]); T = _run(rings); S = _run([[r[i % n] for r in rings] for i in range(n+1)]); F, U = [], []
    if uv: S = [uv[0]+(uv[2]-uv[0])*s/S[-1] for s in S]; T = [uv[1]+(uv[3]-uv[1])*t/T[-1] for t in T]
    for j in range(len(rings)-1):
        for i in range(n): k = (i+1) % n; F.append([j*n+i, j*n+k, (j+1)*n+k, (j+1)*n+i]); U.append([(S[i], T[j]), (S[i+1], T[j]), (S[i+1], T[j+1]), (S[i], T[j+1])])
    side = len(F)
    if caps[0]: F.append(list(range(n))[::-1]); U.append([(0, 0)]*n)
    if caps[1]: F.append([(len(rings)-1)*n+i for i in range(n)]); U.append([(0, 0)]*n)
    o = K.from_data([p for r in rings for p in r], F, mat, U, name, sharp=sharp); outward(o)
    if len(F) > side: K.uv_box(o, faces=range(side, len(F)))
    return K.shade(o, sharp)

def inset(pts, d):
    """Offset a counter-clockwise 2D outline inwards (outwards if negative) with mitred corners."""
    if abs(d) < 1e-9: return list(pts)
    out = []
    for i, p in enumerate(pts):
        a, p, b = Vector(pts[i-1]), Vector(p), Vector(pts[(i+1) % len(pts)]); e, f = (p-a).normalized(), (b-p).normalized()
        n, m = Vector((-e.y, e.x)), Vector((-f.y, f.x)); h = (n+m).normalized(); out.append(tuple(p+h*(d/max(.45, h.dot(n)))))
    return out

def puck(outline, steps, mat, caps=(1, 1), sharp=40, loc=(0, 0, 0), rot=(0, 0, 0)):
    """Solid with a 2D outline (XY) and a shaped rim: steps = [(inset, z), ...] from bottom to top.
    outline is a list of points, or (w, h, r, seg) for a rounded rectangle, which may be inset further than its radius."""
    def ring(i): return inset(outline, i) if isinstance(outline, list) else K.rrect(outline[0]-2*i, outline[1]-2*i, max(outline[2]-i, .0004), outline[3])
    return K.xform(loft([[(x, y, z) for x, y in ring(i)] for i, z in steps], mat, caps, sharp), loc, rot)

def softbox(size, r, cuts=(1, 1, 1), mat='fabric_black', cseg=2, bulge=(0, 0, 0), fn=None, loc=(0, 0, 0), rot=(0, 0, 0), sharp=70):
    """Box with spherical corners of radius r whose faces can swell like stuffed cloth (bulge = metres at the middle of the
    x, y and z faces). cuts = cells across the flat part of each axis, or explicit positions -1..1. fn(p) -> p deforms the result
    before shading."""
    H = [s/2 for s in size]; r = min(r, *H); I = [h-r for h in H]
    def axis(c):
        e = [r*math.tan(math.pi/4*k/cseg) for k in range(1, cseg+1)]; q = I[c]
        return [-q-x for x in reversed(e)]+([q*t for t in ([2*k/cuts[c]-1 for k in range(cuts[c]+1)] if isinstance(cuts[c], int) else cuts[c])] if q > 1e-6 else [0.0])+[q+x for x in e]
    A = [axis(c) for c in range(3)]; ids, V, F = {}, [], []
    def vert(p):
        key = tuple(round(x, 6) for x in p)
        if key not in ids:
            q = Vector([max(-I[c], min(I[c], p[c])) for c in range(3)]); n = (Vector(p)-q).normalized(); w = q+n*r
            f = [max(0, 1-(w[c]/H[c])**2) for c in range(3)]
            w += Vector([n[c]*abs(n[c])*bulge[c]*f[(c+1) % 3]*f[(c+2) % 3] for c in range(3)])
            ids[key] = len(V); V.append(Vector(fn(w)) if fn else w)
        return ids[key]
    for c in range(3):
        a, b = (c+1) % 3, (c+2) % 3
        for s in (-1, 1):
            for i in range(len(A[a])-1):
                for j in range(len(A[b])-1):
                    q = []
                    for u, v in ((i, j), (i+1, j), (i+1, j+1), (i, j+1)): p = [0, 0, 0]; p[c] = s*H[c]; p[a] = A[a][u]; p[b] = A[b][v]; q.append(vert(p))
                    F.append(q if s > 0 else q[::-1])
    return K.xform(K.from_data(V, F, mat, None, 'softbox', sharp=sharp), loc, rot)

def strap(points, up, w, t, mat, corner=0, sharp=35, closed=False, laid=False):
    """Flat band along a polyline. `up` is the direction of its thickness: one vector, or one per point. laid = it lies on
    something, so the underside is left out."""
    O = [Vector(p) for p in points]; P = K.fillet(O, corner, 3) if corner else O; n = len(P); rings = []; many = isinstance(up[0], (tuple, list, Vector))
    def up_at(i):                                               # rounding adds points, so look the direction up by position
        if not many: return Vector(up)
        if not corner: return Vector(up[i])
        best = None
        for k in range(len(O)-1):
            e = O[k+1]-O[k]; t = max(0, min(1, (P[i]-O[k]).dot(e)/max(e.dot(e), 1e-12))); q = (O[k]+e*t-P[i]).length
            if best is None or q < best[0]: best = (q, k, t)
        return Vector(up[best[1]]).lerp(Vector(up[best[1]+1]), best[2])
    for i, p in enumerate(P):
        u = up_at(i); a, b = (P[i-1], P[(i+1) % n]) if closed else (P[max(i-1, 0)], P[min(i+1, n-1)])
        d = (b-a).normalized(); s = d.cross(u).normalized(); u = s.cross(d).normalized(); rings.append([p-s*w/2, p+s*w/2, p+s*w/2+u*t, p-s*w/2+u*t])
    o = loft(rings+rings[:1], mat, (0, 0), sharp, name='strap') if closed else loft(rings, mat, sharp=sharp, name='strap')
    if laid:
        bm = K.bmesh.new(); bm.from_mesh(o.data); K.bmesh.ops.delete(bm, geom=list(bm.faces)[0:4*(len(rings)-(not closed)):4], context='FACES'); bm.to_mesh(o.data); bm.free(); o.data.update()
    return o

def girdle(w, h, r, width, t, mat, seg=3, plane='xz', at=0, centre=(0, 0), skip=None):
    """Band lying around a rounded rectangle in the xz, yz or xy plane: straps, frames, zip lines. skip = side to leave open ('b' bottom)."""
    P = K.rrect(w, h, r, seg); N = [(math.cos(math.radians(90*c+90*k/seg)), math.sin(math.radians(90*c+90*k/seg))) for c in range(4) for k in range(seg+1)]
    f = dict(xz=lambda a, b, c: (a, c, b), yz=lambda a, b, c: (c, a, b), xy=lambda a, b, c: (a, b, c))[plane]
    P = [f(x+centre[0], y+centre[1], at) for x, y in P]; N = [f(x, y, 0) for x, y in N]
    if skip == 'b': k = 3*(seg+1); P, N = P[k:]+P[:k], N[k:]+N[:k]
    return strap(P, N, width, t, mat, closed=skip is None, laid=True)

class Surface:
    """Nearest-surface queries, for laying straps, zips and badges onto soft shapes without gaps."""
    def __init__(self, *objs):
        V, F = [], []
        for o in objs: k = len(V); V += [v.co.copy() for v in o.data.vertices]; F += [[i+k for i in f.vertices] for f in o.data.polygons]
        self.bvh = BVHTree.FromPolygons(V, F)
    def hug(self, points, lift=.0, n=0):
        """Move points onto the surface; n > 0 first resamples the polyline. Returns points and smoothed normals for strap()."""
        P = [Vector(p) for p in points]
        if n:
            L = _run([[p] for p in P]); Q = []
            for k in range(n+1):
                s = L[-1]*k/n; i = next(i for i in range(1, len(L)) if L[i] >= s-1e-9); Q.append(P[i-1].lerp(P[i], (s-L[i-1])/max(1e-9, L[i]-L[i-1])))
            P = Q
        H = [self.bvh.find_nearest(p)[:2] for p in P]; N = [h[1] for h in H]; m = len(N)
        N = [(N[max(i-1, 0)]+N[i]*2+N[min(i+1, m-1)]).normalized() for i in range(m)]; return [h[0]+q*lift for h, q in zip(H, N)], N
    def ring(self, x, cy, cz, n=18, lift=.0, a0=0, a1=360):
        """Loop around the cross-section at x, seen from the axis (cy, cz); angles from +Y towards +Z."""
        full = a1-a0 >= 360; P, N = [], []
        for k in range(n if full else n+1):
            a = math.radians(a0+(a1-a0)*k/n); d = Vector((0, math.cos(a), math.sin(a))); h = self.bvh.ray_cast(Vector((x, cy, cz))+d, -d)
            if h[0] is not None: P.append(h[0]+h[1]*lift); N.append(h[1])
        return P, N
    def pin(self, part, p, lift=.0005):
        """Stand a part (modelled at the origin, facing -Y) on the surface point nearest to p."""
        q, n = self.bvh.find_nearest(Vector(p))[:2]; x = Vector((0, 0, 1)).cross(-n); x = (-x if x.dot(Vector((1, 0, 0))) < -.3 else x).normalized() if x.length > 1e-3 else Vector((1, 0, 0))
        z = x.cross(-n).normalized(); part.data.transform(Matrix.Translation(q+n*lift) @ Matrix((x, -n, z)).transposed().to_4x4()); return part

def keep(o, pred):
    """Delete the faces whose centre fails the test."""
    bm = K.bmesh.new(); bm.from_mesh(o.data); K.bmesh.ops.delete(bm, geom=[f for f in bm.faces if not pred(f.calc_center_median())], context='FACES'); bm.to_mesh(o.data); bm.free(); o.data.update(); return o

def lengthways(o):
    """Turn the UVs a quarter so that wood grain and brushing run along a bar instead of around it."""
    for l in o.data.uv_layers.active.data: l.uv = (l.uv.y, l.uv.x)
    return o

def rest(o):
    """Set something that was tilted down on the floor again."""
    return K.xform(o, (0, 0, -min(v.co.z for v in o.data.vertices)))

def label(name, w, h, loc=(0, 0, 0), rot=(0, 0, 0), glow=False):
    """Flat printed label standing in XZ and facing -Y before rotation."""
    return K.quad(w, h, loc, rot, 'decal_emit' if glow else 'decal', art(name))

def wrap(uv, r, z0, z1, a0, a1, seg=10, r1=None, mat='decal', loc=(0, 0, 0)):
    """Label bent around a vertical cylinder or cone, a0..a1 in degrees from the front (-Y) towards +X."""
    r1 = r if r1 is None else r1
    def fn(u, v): a = math.radians(a0+(a1-a0)*u); q = r+(r1-r)*v; return (q*math.sin(a), -q*math.cos(a), z0+(z1-z0)*v)
    return K.xform(patch(seg, 1, fn, mat, uv), loc)

def sticker(name, outline, loc=(0, 0, 0), rot=(0, 0, 0), glow=False):
    """Printed shape with a 2D outline (its bounding box fills the artwork), standing in XZ facing -Y."""
    u0, v0, u1, v1 = art(name); xs, ys = zip(*outline); x0, y0, w, h = min(xs), min(ys), max(xs)-min(xs), max(ys)-min(ys)
    o = K.from_data([(x, 0, y) for x, y in outline], [list(range(len(outline)))], 'decal_emit' if glow else 'decal', [[(u0+(u1-u0)*(x-x0)/w, v0+(v1-v0)*(y-y0)/h) for x, y in outline]], smooth=False)
    return K.xform(o, loc, rot)

def circle(r, seg, ph=0): return [(r*math.cos(2*math.pi*i/seg+ph), r*math.sin(2*math.pi*i/seg+ph)) for i in range(seg)]

def plate(outline, t, mat, loc=(0, 0, 0), rot=(0, 0, 0), bev=.002, holes=()):
    """Extruded outline whose rounded corners shade smoothly and whose rim carries one highlight bevel."""
    o = K.extrude(outline, t, mat, holes=holes); K.shade(o, 35)
    if bev: K.bevel(o, bev, 1, angle=40)
    return K.xform(K.uv_box(o), loc, rot)

def profile_yz(outline, w, mat, x=0, bev=.003):
    """Extrude an outline given as (y, z) points across x, centred on x. Used for legs, brackets and side cheeks."""
    o = K.extrude(outline, w, mat); K.shade(o, 35)
    if bev: K.bevel(o, bev, 1, angle=40)
    o.data.transform(Matrix(((0, 0, 1, x-w/2), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))); return K.uv_box(o)

def wheel(r, w, loc=(0, 0, 0), yaw=0, seg=14, hub='plastic_grey', tyre='rubber_black'):
    """Small solid wheel standing on edge, axle along X before yaw. loc = axle centre."""
    t = K.lathe([(r*.62, -w/2), (r*.93, -w/2), (r, -w*.28), (r, w*.28), (r*.93, w/2), (r*.62, w/2)], tyre, seg, sharp=50)
    h = K.lathe([(0, -w*.42), (r*.62, -w*.42), (r*.62, w*.42), (0, w*.42)], hub, max(8, seg-4))
    return K.xform(K.xform(K.join([t, h]), rot=(0, 90, 0)), loc, (0, 0, yaw))

def castor(r, w, h, loc=(0, 0, 0), yaw=0, seg=12, mat='steel', trail=.35):
    """Swivel castor: wheel in a pressed fork below a mounting plate at height h."""
    x = w/2+.004; y = r*trail; fork = [profile_yz([(-r*.45, r*1.12+.012), (y-.012, r-.012), (y+.012, r-.012), (r*.62, r*1.12+.012)], .003, mat, s*x, 0) for s in (-1, 1)]
    top = K.box((2*x+.003, r*1.07, .004), (0, r*.085, r*1.12+.012), mat); stem = K.cyl(.011, h-r*1.12-.014, (0, 0, r*1.12+.012), mat, 8, caps=False)
    return K.xform(K.join([wheel(r, w, (0, y, r), 0, seg), *fork, top, stem]), loc, (0, 0, yaw))

def lerp(a, b, t): return a+(b-a)*t
def smooth(t): t = max(0.0, min(1.0, t)); return t*t*(3-2*t)

# ================================================================== seating
# Tandem sling seating: a black beam on cast pedestals carries polished side frames, and heat-sealed vinyl pads hang
# between them. Side view in (y, z); the passenger faces -Y.
PITCH = .59                                                     # distance between seat centres
SEAT_X = tuple((i-1.5)*PITCH for i in range(4))                 # seat centres of seat4
_FRONT, _HIP, _TOP = Vector((-.325, .420)), Vector((.115, .350)), Vector((.325, .850))

def _sling(a, b, ribs, sag, seed, front, back, split=None):
    """One pad from a to b (y, z points on its top face), quilted by `ribs` welded seams across the seat.
    front/back: extra (along, height) rows that roll the pad over its spreader rods. split = seam index that has torn open."""
    r = random.Random(seed); a, b = Vector(a), Vector(b); L = (b-a).length; d = (b-a)/L; n = Vector((-d.y, d.x)); w = .276; p = L/ribs; off = r.uniform(-.25, .25); slump = sag*r.uniform(.8, 1.25)
    rows = [(s, h, 0) for s, h in front]
    for k in range(ribs):
        if k == split: rows += [(k*p-.004, .003, 1), (k*p, -.012, 1), (k*p+.004, .002, 2)]
        else: rows.append((k*p, -.0055, 0))
        rows += [(k*p+p*f, .0, 0) for f in (.14, .86)]           # steep next to the weld, flat on top: a crisp seam, a soft rib
    rows += [(L, -.0055, 0)]+[(L+s, h, 0) for s, h in back]; cols = [-1, -.93, -.6, -.22, .16, .58, .93, 1] if split is not None else [-1, -.93, -.36, .36, .93, 1]
    def fn(u, v):
        s, h, torn = rows[int(v)]; e = abs(u); droop = slump*max(0, 1-(abs(u-off*(1-e)))**2)*math.sin(math.pi*max(0, min(1, s/L)))**.7
        if torn: g = max(0, 1-((u-.02)/.72)**2); s += (-1 if s < split*p else 1 if s > split*p else 0)*(.013+.005*math.sin(u*9))*g; h = lerp(-.0055, h, min(1, g*1.6))
        if e > .99: h = min(h, 0)*.3-.015                         # the welded edge pinches flat
        q = a+d*s+n*(h-droop); return (u*w, q.x, q.y)
    top = patch(cols, range(len(rows)), fn, 'leather_black', sharp=50)
    if split is not None:                                       # foam shows where the seam has opened
        j = next(i for i, row in enumerate(rows) if row[2] == 1); m = len(cols)-1; K.set_mat(top, 'fabric_tan', [f for q in (j, j+1) for f in range(q*m+1, q*m+m-1)])
    def under(u, v): q = a+d*(L*v)+n*((-.0152 if abs(u) > .99 or not 0 < v < 1 else -.027)-slump*.8*(1-u*u)*math.sin(math.pi*v)); return (u*w, q.x, q.y)          # meets the pinched edges of the top, so that the pad is closed all round
    return K.join([top, patch([-1, -.94, 0, .94, 1], [-.04, .5, 1.02], under, 'leather_black', flip=True)])

def _seat(x, seed, split=None):
    """Seat and back pad between two side frames."""
    seat = _sling((-.312, .4356), (.082, .3745), 6, .019, seed, [(-.006, -.036), (-.029, -.031), (-.037, -.016), (-.026, -.003)], [(.011, -.012)], split)
    back = _sling((.143, .409), (.3105, .831), 6, .012, seed+50, [(-.012, -.016)], [(.016, -.003), (.024, -.016), (.014, -.032)])
    return K.xform(K.join([seat, back]), (x, 0, 0))

def _side_frame(x, arm=True):
    """Cast aluminium rail that carries seat and back, with a flat-bar arm and its black urethane pad."""
    rail = [(.012, 0), (.006, .007), (-.012, .007), (-.016, 0), (-.012, -.007), (.006, -.007)]
    P = [(x, *q) for q in (_FRONT-Vector((.004, 0)), _HIP, _TOP+Vector((.004, .009)))]; out = [K.sweep(rail, P, 'alu', corner=.10, cseg=3, sharp=50)]
    if arm:
        bar = [(.004, -.0135), (.004, .0135), (.001, .017), (-.004, .014), (-.004, -.014), (.001, -.017)]
        out.append(K.sweep(bar, [(x, -.232, .405), (x, -.262, .604), (x, .218, .604)], 'alu', corner=.07, cseg=3, sharp=40))
        out.append(puck((.046, .29, .021, 2), [(.003, 0), (0, .004), (0, .010), (.007, .0145)], 'plastic_black', caps=(0, 1), sharp=55, loc=(x, -.022, .608)))
    out.append(profile_yz([(-.052, .372), (-.022, .262), (.072, .262), (.092, .350)], .010, 'alu_dark', x, 0)); return out

def _pedestal(x):
    """Inverted-T aluminium leg with adjustable glides."""
    side = [(-.300, .013), (-.10, .017), (.025, .024), (.15, .017), (.350, .013), (.350, .026), (.13, .052), (.078, .082), (.066, .215), (-.016, .215), (-.028, .082), (-.08, .052), (-.300, .026)]
    return [profile_yz(side, .046, 'alu', x, .005)]+[K.cyl(.021, .014, (x, y, 0), 'rubber_black', 10) for y in (-.282, .332)]

def _tandem(slots, seed, split=None):
    """slots: 's' seat, 't' table. split = (slot, seam) of a torn pad."""
    n = len(slots); X = [(i-(n-1)/2)*PITCH for i in range(n)]; edge = [(i-n/2)*PITCH for i in range(n+1)]; out = []
    for i, (x, s) in enumerate(zip(X, slots)):
        if s == 's': out.append(_seat(x, seed+i, split[1] if split and split[0] == i else None))
        else: out += _seat_table(x)
    for x in edge: out += _side_frame(x)
    for i in range(1, n, max(1, n-2)): out += _pedestal(edge[i])
    a, b = edge[0]-.012, edge[-1]+.012; out.append(K.box((b-a, .072, .048), (0, .025, .238), 'paint_dark', .005))
    runs = [[edge[0], edge[-1]]] if 't' not in slots else [[edge[i], edge[i+1]] for i in range(n) if slots[i] == 's']
    for y, z in ((-.306, .4145), (.098, .3465), (.1655, .434), (.3235, .827)):    # spreader rods inside the pads; they show between pad and rail
        out += [K.tube([(a+.002, y, z), (b-.002, y, z)], .0075, 'alu', 6, caps=False) for a, b in runs]
    return out

def _seat_table(x):
    top = puck((.53, .50, .045, 3), [(.004, 0), (0, .003), (0, .021), (.003, .024)], 'laminate_dark', caps=(1, 0), loc=(x, -.045, .4255))
    face = K.xform(K.extrude(K.rrect(.524, .494, .043, 3), .0005, 'laminate_white'), (x, -.045, .4493)); post = K.box((.09, .09, .17), (x, .02, .34), 'paint_dark', .004)
    return [top, face, post, K.box((.36, .05, .012), (x, .0, .4195), 'paint_dark')]

@prop('seat4', lod=.30, ao=.55)
def seat4():
    """Four-seat beam seating, 2.42 x .72 x .86 m."""
    return K.join(_tandem('ssss', 3))

@prop('seat4_worn', lod=.30, ao=.55)
def seat4_worn():
    """seat4 with the third pad torn along a seam and mended, badly, with silver tape."""
    x = SEAT_X[2]; o = _tandem('ssss', 11, split=(2, 3)); a, b = Vector((-.312, .4356)), Vector((.082, .3745)); d = (b-a).normalized(); n = Vector((-d.y, d.x))
    def tape(x0, s0, x1, s1, w, lift):                          # follows the ribs loosely, one corner has let go
        T = []
        for t in (0, .12, .3, .5, .7, .88, 1): s = lerp(s0, s1, t); q = a+d*s+n*(.0012-.019*max(0, 1-(lerp(x0, x1, t)/.276)**2)*math.sin(math.pi*s/.4)**.7+lift*max(0, (t-.8)/.2)**2); T.append((x+lerp(x0, x1, t), q.x, q.y))
        return strap(T, (0, n.x, n.y), w, .0008, 'plastic_silver')
    return K.join(o+[tape(-.085, .125, -.055, .285, .048, 0), tape(.012, .128, .030, .262, .048, .016), tape(-.215, .33, -.100, .345, .048, .0)])

@prop('seat2_table', lod=.32, ao=.55)
def seat2_table():
    """Two seats with a laminate table between them, 1.81 m wide. Table top (.53 x .50 m, centre y = -.045) at z = .45."""
    return K.join(_tandem('sts', 23))

# ================================================================== gate furniture
def _monitor(name, loc, yaw, tilt=8):
    """19-inch desk monitor of the mid 2000s, screen towards -Y before yaw. loc = centre of its foot."""
    w, h, zc = .435, .292, .285
    head = [puck((w, h, .008, 2), [(.002, 0), (0, .003), (0, .020), (.006, .026)], 'plastic_black', rot=(90, 0, 0), loc=(0, .013, 0)),          # bezel, rim forwards
            puck((w-.03, h-.03, .012, 2), [(0, 0), (.012, .006), (.060, .026), (.072, .029)], 'plastic_black', caps=(0, 1), rot=(-90, 0, 0), loc=(0, .012, 0)),
            label(name, .394, .239, (0, -.0145, .010), glow=True), K.box((.02, .003, .006), (0, -.0138, -.130), 'plastic_silver'), K.box((.004, .002, .003), (.185, -.0142, -.130), 'em_green')]
    head += [K.box((.20, .002, .004), (0, .0425, z), 'void_black') for z in (.05, .062, .074)]                                                                      # vents
    head = K.xform(K.join(head), (0, 0, zc), (-tilt, 0, 0)); neck = K.box((.07, .028, .22), (0, .052, .13), 'plastic_black', .006, rot=(-6, 0, 0))
    foot = puck((.24, .17, .05, 3), [(0, 0), (.001, .008), (.012, .014)], 'plastic_black', caps=(0, 1), loc=(0, .03, 0))
    return K.xform(K.join([head, neck, foot]), loc, (0, 0, yaw))

def _keyboard(loc, yaw):
    """Low desk keyboard; five raised rows carry the printed key tops. Typist sits at -Y before yaw."""
    out = [K.box((.448, .152, .014), (0, 0, .011), 'plastic_black', .004, rot=(4, 0, 0))]
    for i in range(5):
        y0 = -.060+i*.0242; z = .021+(y0+.012)*math.sin(math.radians(4)); u = art('keys', 0, 1-(i+1)/5, 1, 1-i/5)
        rows = [(y0-.0015, z-.006, 0), (y0+.0012, z, .10), (y0+.0205, z+.0008, .90), (y0+.0225, z-.006, 1)]
        out.append(patch(1, range(4), lambda a, b: ((a-.5)*.430, rows[int(b)][0], rows[int(b)][1]), 'decal', u, sharp=20))
    return K.xform(K.join(out), loc, (0, 0, yaw))

def _gooseneck(loc, yaw):
    """Paging microphone: weighted base with a lit talk button, steel gooseneck, foam windscreen."""
    base = puck((.115, .15, .022, 3), [(0, 0), (.001, .020), (.007, .028)], 'plastic_black', caps=(0, 1))
    neck = K.tube([(0, .040, .024), (0, .046, .16), (0, .015, .285), (0, -.055, .335)], .0052, 'steel_dark', 8, corner=.16, cseg=5, caps=False)
    cap = K.lathe([(.0052, -.012), (.0085, -.010), (.0085, .006), (.0125, .010), (.0165, .024), (.0155, .042), (.009, .053), (0, .056)], 'rubber_black', 12, sharp=60)
    return K.xform(K.join([base, neck, K.xform(cap, (0, -.055, .335), (62, 0, 0)), K.lathe([(.010, .020), (.010, .033), (.0075, .036), (.0075, .030)], 'steel', 10, (0, .040, 0)),
                           plate(K.rrect(.050, .030, .005, 2), .006, 'plastic_grey', (0, -.030, .027), bev=.0015), K.box((.012, .004, .001), (0, -.0545, .0285), 'em_red')]), loc, (0, 0, yaw))

@prop('podium', lod=.34, ao=.7)
def podium():
    """Gate counter, 2.4 m. Passengers stand at -Y, the agent (whom nobody has seen) at +Y."""
    def shell(inset_, z0, z1, mat, rear=.33, r=.11):            # laminate skin wrapped around front and rounded corners
        x, y = 1.17-inset_, -.345+inset_; P = K.fillet([(-x, rear, 0), (-x, y, 0), (x, y, 0), (x, rear, 0)], r, 5); S = _run([[p] for p in P])
        return patch(range(len(P)), [0, 1], lambda u, v: (P[int(u)].x, P[int(u)].y, lerp(z0, z1, v)), mat, sharp=50)
    out = [shell(.045, 0, .115, 'steel'), shell(.004, .115, .125, 'void_black'), shell(0, .125, .765, 'laminate_grey'), shell(.006, .765, .777, 'alu'), shell(0, .777, 1.06, 'laminate_white')]
    out += [K.box((.005, .004, .935), (x, -.3445, .592), 'void_black') for x in (-.385, .385)]                      # panel joints
    # transaction ledge: chipboard core, dark laminate face, and an edge band that has let go at one corner
    ring = K.rrect(2.40, .36, .10, 5); out.append(puck(ring, [(.0012, 0), (.0012, .038)], 'cardboard', caps=(1, 0), loc=(0, -.205, 1.06)))
    out.append(K.xform(puck(ring, [(.0008, 0), (.0004, .0016)], 'laminate_dark', caps=(0, 1), loc=(0, -.205, 1.098))))
    def band(first, count, loose=0):                            # follows the outline counter-clockwise; ring points 12-17 are the front left corner
        path = [Vector((*ring[(first+i) % len(ring)], 1.0795))-Vector((0, .205, 0)) for i in range(count)]; nor = []
        for i in range(count): d = (path[min(i+1, count-1)]-path[max(i-1, 0)]).normalized(); nor.append(Vector((d.y, -d.x, 0)))
        a, d, q = path[-1], (path[-1]-path[-2]).normalized(), nor[-1] if not loose else Vector((0, -1, 0))
        for t in (.035, .07, .105, .135)[:loose]: path.append(a+d*t*.95+q*(t*t*2.6)-Vector((0, 0, .6*t*t))); nor.append((q-d*(t*4.6)).normalized())
        return strap(path, nor, .040, .0013, 'laminate_white')
    out += [band(11, 8, 4), band(22, 14)]
    out += [K.cyl(.016, .134, (x, -.075, .926), 'steel', 10, caps=False) for x in (-1.05, -.35, .35, 1.05)]+[K.quad(2.16, .125, (0, -.298, .0625), (0, 0, 180), 'steel')]
    back = shell(.0045, .92, 1.06, 'laminate_dark'); back.data.flip_normals(); out.append(back)                    # inside of the front, seen between worktop and ledge
    # agent side: worktop, two drawer pedestals, modesty panel and shelf
    out.append(plate(K.rrect(2.30, .60, .012, 1), .028, 'laminate_grey', (0, .045, .90), bev=.003)); out.append(K.quad(2.26, .80, (0, -.325, .50), (0, 0, 180), 'laminate_dark'))
    for s in (-1, 1):
        out.append(K.box((.50, .54, .80), (s*.895, .04, .50), 'laminate_grey')); out.append(K.quad(.47, .115, (s*.885, .29, .057), (0, 0, 180), 'steel'))
        out += [K.box((.026, .40, .943), (s*1.1555, .125, .5915), 'laminate_white', .003), K.box((.030, .012, 1.066), (s*1.1555, .330, .533), 'alu', .003)]      # wing
        for z, h in ((.215, .20), (.46, .27), (.745, .27)): out += [K.box((.484, .016, h), (s*.895, .316, z), 'laminate_white', .0025), K.box((.13, .014, .012), (s*.895, .330, z+h*.5-.045), 'alu', .003)]
    out.append(K.box((1.29, .36, .02), (0, -.10, .52), 'laminate_grey')); out.append(K.box((.10, .10, .012), (.31, -.12, .536), 'paper', rot=(0, 0, 12)))
    # what the agent works with
    out += [_monitor('mon_a', (-.50, -.02, .928), 171), _monitor('mon_b', (.36, -.03, .928), 187), _keyboard((-.49, .215, .928), 177), _keyboard((.33, .225, .928), 183)]
    out.append(puck([(x*(1-.10*(y > 0)), y) for x, y in K.rrect(.058, .102, .026, 3)], [(0, 0), (0, .012), (.006, .026), (.018, .032)], 'plastic_black', caps=(0, 1), loc=(.03, .21, .928), rot=(0, 0, 14)))
    out.append(_gooseneck((-.085, .075, .928), 176))
    # boarding pass printer with one pass half printed
    P = [plate(K.rrect(.23, .32, .018, 2), .125, 'plastic_grey', bev=.006), plate(K.rrect(.21, .20, .012, 2), .035, 'plastic_black', (0, -.045, .125), bev=.006), K.box((.20, .006, .012), (0, .161, .072), 'void_black'), K.box((.20, .05, .006), (0, .18, .030), 'plastic_black', .002)]
    P += [K.xform(patch(3, [0, .5, 1], lambda u, v: ((.5-u)*.187, .158+v*.074, .074-.018*v*v), 'decal', art('bpass', 0, .10, 1, 1), flip=True, sharp=60)), K.box((.006, .003, .006), (.085, .161, .098), 'em_green'), K.box((.006, .003, .006), (.070, .161, .098), 'em_amber')]
    out.append(K.xform(K.join(P), (.93, .03, .928), (0, 0, -5)))
    # passenger side: scanner, and a notice in an acrylic stand
    q = [profile_yz([(-.085, 0), (.085, 0), (.085, .115), (.055, .125), (-.078, .040), (-.085, .030)], .15, 'plastic_black', 0, .006), K.xform(plate(K.rrect(.094, .094, .010, 2), .003, 'screen_black', bev=.001), (0, -.014, .0835), (32.6, 0, 0))]
    q += [K.xform(K.box((.060, .004, .0015), (0, 0, 0), 'em_red'), (0, -.013, .0872), (32.6, 0, 0)), K.box((.052, .003, .005), (0, -.0855, .019), 'em_green'), K.tube([(.03, .08, .02), (.05, .125, .012), (.09, .165, .004), (.10, .21, -.02)], .003, 'rubber_black', 5, corner=.03, cseg=2)]
    out.append(K.xform(K.join(q), (.80, -.235, 1.1), (0, 0, -9)))
    n_ = [label('notice', .210, .145, (0, -.0032, .083), (-14, 0, 0)), K.xform(K.quad(.210, .145, (0, 0, 0), (0, 0, 180), 'paper'), (0, -.0026, .083), (-14, 0, 0)), K.xform(K.box((.220, .0030, .158), (0, 0, .080), 'glass_clear', .001), rot=(-14, 0, 0)), K.box((.220, .075, .003), (0, .030, .0015), 'glass_clear')]
    out.append(K.xform(K.join(n_), (-.78, -.255, 1.0998), (0, 0, 7)))
    out += [K.tube([(x, .055, .95), (x-.02, .02, .935), (x-.05, -.10, .934), (x+.02, -.24, .934), (x+.03, -.29, .92)], .0035, 'rubber_black', 5, corner=.05, cseg=2, caps=False) for x in (-.47, .39)]
    return K.join(out)

# ================================================================== barriers
POST_LOOP = .062                                                # x of the rope loops on stanchion_velvet, z = .902

@prop('stanchion_velvet', lod=.3, ao=.4)
def stanchion_velvet():
    """Brass museum post, 0.98 m; rope loops at z = .902 on +/-X."""
    base = K.lathe([(.168, .001), (.17, .006), (.17, .016), (.16, .026), (.10, .040), (.045, .052), (.030, .075), (.0255, .10)], 'brass', 32)
    post = K.lathe([(.0255, .10), (.0255, .872), (.033, .877), (.0345, .882), (.0345, .922), (.033, .927), (.0255, .931), (.0255, .942), (.030, .948), (.034, .962), (.030, .976), (.018, .984), (0, .986)], 'brass', 20)
    loops = [K.tube([(s*(POST_LOOP-.017)+s*.018*math.cos(a), 0, .902+.018*math.sin(a)) for a in [math.radians(q) for q in range(-130, 131, 26)]], .0035, 'brass', 6) for s in (-1, 1)]
    return K.join([base, post, *loops])

@prop('rope_velvet', lod=.4, ao=.3, solid=True)
def rope_velvet():
    """Red velvet rope hooked between two stanchion_velvet standing at x = +/-.75."""
    slope = 34; c, d = math.cos(math.radians(slope)), math.sin(math.radians(slope)); hook = Vector((.75-POST_LOOP+.007, 0, .893))          # inside the post's loop, lower edge
    end = hook-Vector((c, 0, d))*.080; sag = math.tan(math.radians(slope))*end.x/2; out = [K.catenary((-end.x, 0, end.z), (end.x, 0, end.z), sag, .0165, 'velvet_red', 16, 8)]
    for s in (-1, 1):                                           # ferrule and swivel hook continue the rope's end tangent
        f = K.lathe([(.0165, 0), (.0195, .003), (.0195, .036), (.0165, .042), (.007, .047), (.0055, .055)], 'brass', 9, sharp=30)
        h = K.tube([(0, y, z) for y, z in ((0, .054), (.006, .061), (.0075, .072), (.004, .081), (-.004, .081), (-.0075, .072), (-.006, .061))], .0028, 'brass', 4, closed=True)
        out.append(K.xform(K.join([f, h]), (s*end.x, 0, end.z), (0, s*(90-slope), 0)))
    return K.join(out)

@prop('stanchion_belt', lod=.3, ao=.4)
def stanchion_belt():
    """Queue post with a retractable belt cassette, 1.0 m. Belt centre at z = .945; receivers on all four sides."""
    base = K.lathe([(0, 0), (.170, 0), (.177, .005), (.177, .016), (.168, .022), (.095, .036), (.046, .050), (.0312, .061)], 'paint_dark', 26)
    foot = K.lathe([(.1795, .001), (.1795, .013), (.1765, .0165)], 'rubber_black', 26)
    post = K.lathe([(.0315, .055), (.0315, .900)], 'paint_dark', 18); head = K.lathe([(.0315, .894), (.0385, .899), (.0385, .985), (.034, .996), (0, .999)], 'plastic_black', 18, sharp=30)
    out = [base, foot, post, head]
    for a in (0, 90, 180): c = K.join([K.box((.034, .012, .066), (0, -.040, .945), 'plastic_black', .003), K.box((.018, .003, .058), (0, -.0462, .950), 'void_black')]); out.append(K.xform(c, rot=(0, 0, a+90)))
    c = K.join([K.box((.020, .010, .064), (0, -.0395, .945), 'plastic_black', .003), K.box((.010, .012, .050), (0, -.041, .945), 'fabric_navy'), K.box((.026, .014, .056), (0, -.0515, .945), 'plastic_grey', .003)]); out.append(K.xform(c, rot=(0, 0, 0)))
    return K.join(out)

def _belt(length):
    """Belt between two posts, pulled out, slightly slack and turned. Posts stand at x = +/-length/2."""
    a, b = -length/2+.038, length/2-.050; sag = .016*(length/2)**2
    def fn(u, v): t = math.sin(math.pi*u); return (lerp(a, b, u), .010*math.sin(u*7)*t+(v-.5)*.012*math.sin(u*5+1), .92+.05*v-sag*t+.002*math.sin(u*11)*t)
    A = patch(11, 1, fn, 'fabric_navy', sharp=80); B = K.copy(A); B.data.flip_normals()
    return K.join([A, B, K.box((.030, .018, .058), (length/2-.043, 0, .945), 'plastic_black')])

@prop('belt_span', lod=1, ao=.2, solid=True)
def belt_span():
    """Two metres of belt between posts at x = +/-1.0. Never scale it (the height would change): use the shorter ones below."""
    return _belt(2.0)

@prop('belt_span_18', lod=1, ao=.2, solid=True)
def belt_span_18(): return _belt(1.8)

@prop('belt_span_13', lod=1, ao=.2, solid=True)
def belt_span_13(): return _belt(1.3)

# ================================================================== baggage trolley
def _trolley(seg=8, wires=6, grip=10):
    """Stainless airport baggage trolley. Nose at -Y, handle and brake bar at +Y; tapers so that a row nests at .27 m.
    Luggage standing at the origin rests at z = .24."""
    r = .0135; T = lambda P, r_=r, c=.06, n=seg, m='steel', caps=False: K.tube(P, r_, m, n, corner=c, cseg=4 if seg > 6 else 3, caps=caps)
    out = [T([(-.285, .36, .172), (-.200, -.455, .214), (.200, -.455, .214), (.285, .36, .172)], c=.09, caps=True)]                                             # chassis hoop
    out.append(T([(-.285, .27, .1765), (-.285, .385, .171), (-.262, .462, 1.005), (.262, .462, 1.005), (.285, .385, .171), (.285, .27, .1765)], c=.055))          # uprights and handle in one bend
    w = max(4, seg-3)
    P = lambda z: .385+(z-.171)*.0923                                                                                                                               # y of the upright at height z
    for i in range(wires): u = i/(wires-1)*2-1; out.append(K.tube([(u*.165, -.452, .2235), (u*.232, P(.19)-.012, .189), (u*.226, P(.535)-.008, .537)], .0050, 'steel', w, corner=.03, cseg=2, caps=False))   # load wires, bent up the back
    out += [K.box((.56-.10*t, .030, .004), (0, lerp(.30, -.36, t), lerp(.180, .2155, t)-.002), 'steel') for t in (0, .5, 1)]
    out += [T([(-.283+.028*(z-.17), P(z), z), (.283-.028*(z-.17), P(z), z)], .0085, 0, w) for z in (.36, .535)]
    # advertising board
    b = K.join([plate(K.rrect(.492, .238, .012, 2), .010, 'plastic_grey', (0, .005, 0), (90, 0, 0), .002), label('trolley', .470, .2285, (0, -.0056, 0)), K.quad(.470, .2285, (0, .0056, 0), (0, 0, 180), 'laminate_white')]); out.append(K.xform(b, (0, P(.665)-.004, .672), (-5.3, 0, 0)))
    # wire basket for hand luggage
    y0, y1, z0, z1 = .175, .425, .800, .905; out.append(T([(-.245, P(z1), z1), (-.235, y0, z1), (.235, y0, z1), (.245, P(z1), z1)], .0062, .04, w)); out.append(K.tube([(-.225, y0+.012, z0), (.225, y0+.012, z0)], .005, 'steel', w, caps=False))
    m = 7 if seg > 6 else 5
    out += [K.tube([(x, y0, z1), (x, y0+.012, z0), (x, y1+.018, z0-.006)], .0032, 'steel', 4, corner=.02, cseg=1, caps=False) for x in [(-.225+.45*i/(m-1)) for i in range(m)]]
    # grip, dead-man brake bar, end cheeks
    out.append(K.xform(K.cyl(.0205, .40, (0, 0, -.20), 'plastic_yellow', grip, .004, bseg=1), (0, .462, 1.005), (0, 90, 0))); out.append(strap([(-.225, .420, .966), (-.205, .432, .950), (.205, .432, .950), (.225, .420, .966)], (0, -.5, .85), .024, .009, 'plastic_black'))
    out += [K.box((.026, .058, .052), (s*.228, .447, .986), 'plastic_black', .006) for s in (-1, 1)]
    out = [K.xform(K.join(out), (0, 0, .028))]                  # puts the load wires at z = .24 in the middle of the trolley
    # rolling gear and bumpers
    for s in (-1, 1): out += [wheel(.080, .034, (s*.262, .335, .080), 0, 14 if seg > 6 else 10), profile_yz([(.300, .204), (.322, .066), (.348, .066), (.372, .204)], .004, 'steel', s*.285, 0), K.lathe([(.013, -.022), (.030, -.020), (.030, .020), (0, .022)], 'rubber_black', 10 if seg > 6 else 8, (s*.196, -.447, .242))]
    out.append(castor(.0625, .030, .235, (0, -.335, 0), 24, 12 if seg > 6 else 9)); out.append(K.box((.38, .075, .005), (0, -.335, .2365), 'steel'))
    out.append(K.tube([(-.13, -.462, .242), (.13, -.462, .242)], .0185, 'rubber_black', 8 if seg > 6 else 6)); return out

@prop('trolley', lod=.34, ao=.5)
def trolley():
    """One baggage trolley, .60 x .97 x 1.05 m."""
    return K.join(_trolley())

@prop('trolley_row', lod=.34, ao=.5)
def trolley_row():
    """Four trolleys pushed into each other; the last one not quite straight."""
    one = K.join(_trolley(5, 4, 8)); row = [K.copy(one, (0, (i-1.5)*.27, 0)) for i in range(3)]+[K.copy(one, (.018, 1.5*.27+.035, 0), (0, 0, 2.2))]; K.delete(one); return K.join(row)

# ================================================================== luggage
def _spinner(x, y, yaw, r=.024, top=.058):
    """Swivel wheel in its housing."""
    w = K.lathe([(0, -.013), (r, -.0105), (r, .0105), (0, .013)], 'rubber_black', 10, sharp=70); w = K.xform(w, (0, .009, r), (0, 90, 0))
    h = puck((.040, .058, .018, 1), [(.003, r+.012), (0, r+.018), (0, top)], 'plastic_black', caps=(1, 0), loc=(0, .006, 0)); return K.xform(K.join([w, h]), (x, y, 0), (0, 0, yaw))

def _carry(length, rise, mat, loc=(0, 0, 0), rot=(0, 0, 0), r=(.0105, .0065), clip='plastic_black', at=.0):
    """Padded grab handle: arch along X rising in +Z, on two end clips."""
    prof = [(r[1]*math.sin(a), r[0]*math.cos(a)) for a in [math.pi/3*k for k in range(6)]]; h = length/2; P = [(-h, 0, 0), (-h*.80, 0, rise*.8), (-h*.4, 0, rise), (h*.4, 0, rise), (h*.80, 0, rise*.8), (h, 0, 0)]
    return K.xform(K.join([K.sweep(prof, P, mat, corner=rise*.55, cseg=1, sharp=75)]+[K.box((.030, .024, .012), (s*h, 0, .004), clip) for s in (-1, 1)]), loc, rot)

def _telescope(half, y, z0, z1, grip='plastic_black'):
    """Pull-out handle: two-stage tubes and a moulded grip."""
    zm = lerp(z0, z1, .55); out = []
    for s in (-1, 1): out += [K.tube([(s*half, y, z0), (s*half, y, zm)], .0085, 'alu', 8), K.tube([(s*half, y, zm), (s*half, y, z1)], .0068, 'alu', 8, caps=False)]
    return out+[K.box((half*2+.045, .026, .030), (0, y, z1+.008), grip, .008, 2), K.box((.030, .012, .006), (0, y-.002, z1+.024), 'plastic_grey')]

def _bagtag(loc, rot=(0, 0, 0), swing=.02, over=None):
    """Adhesive airline tag looped through a handle at loc and hanging down: two printed tails, stuck back to back.
    over = (run, drop): the tag lies towards -Y for `run` metres and then folds over an edge `drop` lower."""
    w, L = .053, .205; u = art('bagtag')
    if over:
        run, drop = over; C = K.fillet([(0, 0, 0), (0, -run, -drop), (.004, -run-.007, -drop-L*.42), (.007, -run-.004, -drop-L+run)], .022, 3); n = len(C); T = _run([[p] for p in C])
        o = sheet(1, range(n), lambda a, v: C[n-1-int(v)]+Vector(((a-.5)*w, 0, 0)), 'decal', uv=u); return K.xform(o, loc, rot)
    f = lambda s: (lambda a, v: ((a-.5)*w, s*.0005+swing*(1-v)*.5+swing*(1-v)**2*.6, -L*(1-v)))
    front = patch(1, 3, f(-1), 'decal', u); back = patch(1, 3, f(1), 'decal', u, flip=True); loop = K.box((w*.62, .010, .005), (0, 0, .001), 'paper')
    return K.xform(K.join([front, back, loop]), loc, rot)

def _nametag(loc, rot=(0, 0, 0), mat='leather_brown'):
    """Leather address label on a thin strap; the card inside is blank."""
    b = puck((.056, .098, .012, 2), [(0, 0), (0, .003)], mat, caps=(1, 1), rot=(90, 0, 0), loc=(0, .0015, -.070)); s = strap([(0, 0, -.026), (.004, -.002, .004), (0, .006, .012)], (0, -1, .15), .010, .0015, mat)
    return K.xform(K.join([b, label('nametag', .040, .062, (0, -.0021, -.074)), s]), loc, rot)

def _zipper(points, up, mat='plastic_black', pull=None, w=.013):
    """Zip: a dark tape with a line of metal teeth; pull = index of the point where the slider hangs."""
    P = [Vector(p) for p in points]; many = isinstance(up[0], (tuple, list, Vector)); out = [strap(P, up, w, .0014, mat, laid=True)]
    q = strap([p+Vector(up[i] if many else up).normalized()*.0014 for i, p in enumerate(P)], up, .0045, .0010, 'steel_dark', laid=True); out.append(q)
    if pull is not None:
        u = Vector(up[pull] if isinstance(up[0], (tuple, list, Vector)) else up).normalized(); p = P[pull]+u*.0035
        out += [K.box((.010, .012, .006), p, 'steel_dark'), K.box((.007, .0035, .030), p+u*.003-Vector((0, 0, .018)), 'steel_dark')]
    return out

def _hardshell(w, d, h, r, mat, ribs, horizontal=False, depth=.0055):
    """Moulded shell body with raised ribs running over the edges; centred on the origin."""
    span = (h if horizontal else w)/2-r; pitch = 2/ribs; cuts = []
    for i in range(ribs): cuts += [-1+pitch*(i+f) for f in (.0, .075, .545, .62)]
    cuts.append(1.0); lift = lambda t: 0 if abs(t) > 1.0001 else (lambda f: 1.0 if .074 < f < .546 else 0.0)(((t+1)/pitch+1e-6) % 1.0)
    def fn(p):
        t = (p.z if horizontal else p.x)/span; q = lift(round(t, 5))
        if horizontal: c = Vector((max(-w/2+r, min(w/2-r, p.x)), max(-d/2+r, min(d/2-r, p.y)), p.z))
        else: c = Vector((p.x, max(-d/2+r, min(d/2-r, p.y)), max(-h/2+r, min(h/2-r, p.z))))
        n = p-c; return p+n.normalized()*depth*q if n.length > 1e-6 else p
    c = (1, 1, cuts) if horizontal else (cuts, 1, 1); return softbox((w, d, h), r, c, mat, 2, fn=fn, sharp=60)

@prop('suitcase_hard', lod=.34, ao=.35)
def suitcase_hard():
    """Ribbed polycarbonate cabin case, .42 x .25 x .62 m, handle pushed in."""
    w, d, h, z = .41, .235, .545, .058; zc = z+h/2; out = [K.xform(_hardshell(w, d, h, .042, 'plastic_teal', 6), (0, 0, zc))]
    out += [girdle(w+.001, h+.001, .042, .016, .0055, 'plastic_black', centre=(0, zc)), girdle(w+.008, h+.008, .045, .0045, .0022, 'steel_dark', centre=(0, zc))]                          # zip band
    out += [_spinner(sx*.158, sy*.078, a) for sx, sy, a in ((-1, -1, 28), (1, -1, -64), (-1, 1, 160), (1, 1, 118))]
    out += [_carry(.155, .026, 'rubber_black', (0, -.045, z+h-.001)), _carry(.150, .024, 'rubber_black', (w/2+.001, -.040, zc), (0, 90, 0))]
    out += [K.box((.185, .034, .008), (0, .078, z+h), 'plastic_black', .003), K.box((.150, .024, .022), (0, .078, z+h+.010), 'plastic_black', .007)]                                          # parked pull handle
    out += [K.box((.010, .036, .075), (w/2+.003, 0, zc+.135), 'plastic_black', .004), label('digits', .030, .011, (w/2+.0086, 0, zc+.142), (0, 0, 90)), plate(K.rrect(.052, .020, .004, 2), .0045, 'chrome', (.0, -d/2-.0030, zc+.165), (90, 0, 0), .001)]
    out.append(_bagtag((.050, -.048, z+h+.022), (0, 0, 6), over=(.068, .020))); return K.join(out)

@prop('suitcase_hard_tall', lod=.34, ao=.35)
def suitcase_hard_tall():
    """Large silver case with horizontal ribs and the pull handle left up, 1.06 m to the grip."""
    w, d, h, z = .49, .285, .70, .060; zc = z+h/2; out = [K.xform(_hardshell(w, d, h, .050, 'plastic_silver', 8, True), (0, 0, zc))]
    out += [girdle(w+.001, h+.001, .050, .020, .0065, 'alu_dark', centre=(0, zc))]+[_spinner(sx*.190, sy*.100, a, .027, .062) for sx, sy, a in ((-1, -1, -20), (1, -1, 75), (-1, 1, 200), (1, 1, 100))]
    out += [K.box((.215, .040, .008), (0, .092, z+h), 'plastic_black', .003)]+_telescope(.075, .092, z+h, 1.050)+[_carry(.165, .028, 'rubber_black', (0, -.050, z+h)), _carry(.165, .026, 'rubber_black', (-w/2-.001, -.052, zc+.02), (0, -90, 0))]
    for s in (-1, 1): out += [K.box((.052, .030, .012), (s*.135, 0, z+h+.0055), 'chrome', .003), K.box((.030, .018, .006), (s*.135, 0, z+h+.013), 'plastic_black', .002)]                     # clasps
    def stuck(name, x, z0, sw, sh, turn):                       # label pressed into the ribs; rows at every rib edge it crosses
        span = h/2-.050; pitch = 2*span/8; E = [(-span+pitch*(i+f), k) for i in range(8) for f, k in ((.0, 0), (.075, 1), (.545, 1), (.62, 0))]; E = [(0, 0)]+[((e-(z0-zc-sh/2))/sh, k) for e, k in E if z0-zc-sh/2 < e < z0-zc+sh/2]+[(1, 0)]; E[0] = (0, E[1][1]); E[-1] = (1, E[-2][1])
        o = patch(1, [e for e, _ in E], lambda u, v: ((u-.5)*sw, -d/2-.0007-.0055*next(k for e, k in E if abs(e-v) < 1e-6), (v-.5)*sh), 'decal', art(name), sharp=60)
        return K.xform(o, (x, 0, z0), (0, turn, 0))
    out += [stuck('fragile', -.085, zc-.120, .150, .080, 0), stuck('route', .110, zc+.150, .112, .075, 0)]
    out.append(_bagtag((.03, .080, 1.047), (0, 0, 172), .03)); return K.join(out)

@prop('suitcase_soft', lod=.34, ao=.35)
def suitcase_soft():
    """Ballistic nylon upright with two bulging front pockets, .43 x .30 x .67 m."""
    w, d, h, z = .42, .225, .585, .050; zc = z+h/2
    body = softbox((w, d, h), .040, (2, 1, 3), 'fabric_navy', 2, (.006, .010, .004), lambda p: Vector((p.x, p.y+.006*(p.z/h), p.z))); out = [K.xform(body, (0, .022, zc))]
    big = softbox((.345, .075, .315), .032, (2, 1, 2), 'fabric_navy', 2, (.0, .016, .0), lambda p: Vector((p.x, p.y-.010*max(0, -p.z/.16), p.z))); keep(big, lambda c: c.y < .034); out.append(K.xform(big, (0, -.112, z+.200)))
    small = softbox((.330, .055, .150), .024, (2, 1, 1), 'fabric_navy', 2, (0, .009, 0)); keep(small, lambda c: c.y < .024); out.append(K.xform(small, (0, -.104, z+.475)))
    e = .040*(1-math.cos(math.pi/4)); G = lambda y: K.tube([Vector((x, y+.006*(q/h), zc+q)) for x, q in K.rrect(w-2*e+.004, h-2*e+.004, .030, 3)], .0044, 'leather_black', 3, closed=True)      # piping along both rims
    out += [G(.022-d/2+e-.001), G(.022+d/2-e+.001)]
    R = lambda ww, hh, rr, zz, yy: [Vector((x, yy, zz+q)) for x, q in K.rrect(ww, hh, rr, 2)]
    top = [p for p in R(.350, .320, .030, z+.200, -.118) if p.z > z+.13]; out += _zipper(top, [(p.x*2, -.05, p.z-z-.1) for p in top], pull=1)
    t2 = [p for p in R(.334, .155, .024, z+.475, -.112) if p.z > z+.44]; out += _zipper(t2, [(p.x*1.2, -.05, p.z-z-.40) for p in t2], pull=len(t2)-2)
    out.append(girdle(w+.002, h+.002, .040, .010, .0035, 'steel_dark', centre=(0, zc), at=.022, skip='b'))                                                                                          # main zip
    for s in (-1, 1): out += [wheel(.032, .024, (s*.168, .098, .032), 0, 11), K.box((.050, .070, .060), (s*.170, .102, .068), 'plastic_black', .012), K.box((.050, .030, .052), (s*.150, -.072, .026), 'plastic_black')]
    out += [K.box((.36, .19, .012), (0, .022, z+.003), 'plastic_black'), _carry(.17, .034, 'leather_black', (0, -.010, z+h+.004), clip='leather_black'), _carry(.16, .028, 'leather_black', (-w/2-.004, .0, zc+.02), (0, -90, 0), clip='leather_black')]
    out += [K.box((.200, .036, .014), (0, .108, z+h+.002), 'plastic_black', .004), K.box((.165, .026, .024), (0, .108, z+h+.016), 'plastic_black', .008), plate(K.rrect(.070, .022, .003, 1), .002, 'plastic_silver', (0, -.1405, z+.490), (90, 0, 0), .0006)]
    out.append(_nametag((-.060, -.012, z+h+.030), (0, 0, 14), 'leather_black')); return K.join(out)

@prop('suitcase_vintage', lod=.36, ao=.35)
def suitcase_vintage():
    """Tan leather case, .64 x .20 x .45 m: brass corners, two straps, somebody's hotel labels."""
    w, d, h = .62, .185, .405; z = .006; zc = z+h/2; q = lambda s, m: [-1, -m, m, 1]
    out = [K.xform(softbox((w, d, h), .022, (2, 1, 2), 'leather_tan', 2, (0, .006, .002)), (0, 0, zc))]
    cap = softbox((w+.005, d+.005, h+.005), .0245, (q(w, .868), q(d, .50), q(h, .80)), 'brass', 2, sharp=70)
    keep(cap, lambda c: abs(c.x) > w/2-.040 and abs(c.y) > d/2-.038 and abs(c.z) > h/2-.040); out.append(K.xform(cap, (0, 0, zc)))
    for y in (-d/2+.012, d/2-.012): out.append(girdle(w-.026, h-.026, .011, .017, .0142, 'leather_brown', 2, centre=(0, zc), at=y))                                                                # sewn edge binding
    out.append(girdle(w+.001, h+.001, .022, .0035, .0008, 'void_black', 2, centre=(0, zc), at=.012))                                                                                                 # lid gap
    for s in (-1, 1):
        x = s*.178; out.append(girdle(d+.012, h+.005, .022, .030, .0032, 'leather_brown', 2, plane='yz', at=x, centre=(0, zc)))
        out += [K.tube([(x+a*.021, -d/2-.0125, zc+.085+b*.017) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], .0026, 'brass', 5, closed=True), K.tube([(x, -d/2-.013, zc+.070), (x, -d/2-.0165, zc+.101)], .0020, 'brass', 5)]
        out += [K.box((.036, .0045, .010), (x, -d/2-.0125, zc+.040), 'leather_brown', .001), strap([(x, -d/2-.0095, zc+.070), (x+.002, -d/2-.0125, zc+.020), (x+.005, -d/2-.0105, zc-.035)], (0, -1, 0), .028, .0028, 'leather_brown')]
        out += [K.box((.040, .040, .006), (s*.110, -.004, z+h+.004), 'brass', .002), K.box((.030, .012, .010), (s*.110, -.016, z+h+.008), 'brass', .002)]                                             # latches
    out += [_carry(.150, .040, 'leather_brown', (0, -.004, z+h+.006), r=(.0125, .0085), clip='brass'), K.box((.052, .030, .003), (0, -.006, z+h+.003), 'brass', .001)]
    out += [K.xform(sticker('hotel', circle(.046, 16)), (-.066, -d/2-.0075, zc+.050), (0, 8, 0)), K.xform(sticker('route', K.rrect(.112, .075, .004, 1)), (.062, -d/2-.0075, zc-.075), (0, -9, 0)), K.xform(sticker('fragile', K.rrect(.092, .049, .003, 1)), (.262, -d/2-.0052, zc-.105), (0, 4, 0))]
    out.append(_nametag((.058, -.010, z+h+.028), (0, 0, -20), 'leather_brown')); return K.join(out)

@prop('suitcase_open', lod=.4, ao=.35)
def suitcase_open():
    """Leather case lying open and completely empty, lined in quilted satin. The crystal floats above (0, -.10, .22)."""
    w, d, h, y0 = .66, .46, .135, -.10; r = .030; rng = random.Random(5); out = []
    def tray(hh, mat, flip, sink=0):                            # open box, rim up; flip = seen from inside
        o = softbox((w-2*sink, d-2*sink, hh*2), r-sink*.6, ([-1, -.5, 0, .5, 1], [-1, 0, 1], [-1, 0, 1]), mat, 2, sharp=70); keep(o, lambda c: c.z < -1e-4); K.xform(o, (0, 0, hh))
        if flip: o.data.flip_normals()
        return o
    def half(hh, lid):                                          # one half in its own frame: rim at z = hh, hinge side at +y
        P = [tray(hh, 'leather_brown', False), tray(hh-.007, 'laminate_white', True, .008)]; P[1].data.transform(Matrix.Translation((0, 0, .007)))
        P.append(girdle(w-.004, d-.004, r, .014, .0040, 'leather_tan', 2, plane='xy', at=hh-.007)); g = K.rrect(w+.003, d+.003, r, 2); i = K.rrect(w-.016, d-.016, r-.005, 2)
        P.append(patch(range(len(g)+1), [0, 1], lambda u, v: (*(g if v < .5 else i)[int(u) % len(g)], hh), 'brass'))          # metal rim
        cap = softbox((w+.005, d+.005, hh*2+.005), r+.0025, ([-1, -.86, .86, 1], [-1, -.80, .80, 1], [-1, -.5, .5, 1]), 'brass', 2, sharp=70)
        keep(cap, lambda c: abs(c.x) > w/2-.052 and abs(c.y) > d/2-.052 and c.z < -hh+.050); P.append(K.xform(cap, (0, 0, hh))); return P
    base = K.join(half(h, False)); out.append(K.xform(base, (0, y0, .004)))
    # quilted floor: buttons pull the satin down on a diagonal grid
    def quilt(nx, ny, lx, ly, amp, seed):
        def fn(u, v): x, y = u*nx, v*ny; b = abs(math.sin(math.pi*(x+y)/2)*math.sin(math.pi*(x-y)/2))**.55; e = min(1, 6*min(u, 1-u, v, 1-v)); return ((u-.5)*lx, (v-.5)*ly, amp*b*e+.002*noise.noise(Vector((u*5, v*5, seed))))
        return patch(nx*2, ny*2, fn, 'laminate_white', sharp=80)
    out.append(K.xform(quilt(6, 4, w-.045, d-.045, .013, 3), (0, y0, .013)))
    # lid, leaning back on its stay
    lid = K.join(half(.085, True)); q = K.xform(quilt(6, 4, w-.045, d-.045, .009, 9), (0, 0, .010))
    n = 26; pocket = patch(n, [0, .5, 1], lambda u, v: ((u-.5)*(w-.030), -.200+.20*v, .024+.022*(1-v*.75)*math.sin(math.pi*u)**.4+(.0045 if int(round(u*n)) % 2 else -.0045)*(1.15-v*.3)), 'laminate_white', sharp=80)
    band = strap([((u-.5)*(w-.032), .003, .030+.0055*math.sin(math.pi*u)**.4) for u in _steps(8)], (0, 0, 1), .012, .002, 'leather_tan')
    hz = h+.004; lid = K.join([lid, q, pocket, band]); K.xform(lid, (0, d/2, -.085)); K.xform(lid, (0, y0+d/2+.004, hz+.004), (75, 0, 0)); out.append(lid)
    for s in (-1, 1): out += [K.box((.060, .012, .022), (s*.20, y0+d/2+.006, hz), 'brass', .003), K.tube([(s*(w/2-.012), y0+.03, hz-.004), (s*(w/2-.016), y0+d/2+.040, hz+.150)], .0028, 'brass', 5), K.box((.034, .008, .030), (s*.16, y0-d/2-.004, hz-.012), 'brass', .003)]
    out.append(_carry(.150, .030, 'leather_tan', (0, y0-d/2-.004, .082), (90, 0, 0), r=(.0125, .0080), clip='brass')); K.xform(out[-1], (0, 0, 0)); out.append(_bagtag((.052, y0-d/2-.034, .083), (78, 0, 6), .006)); return K.join(out)

@prop('duffel', lod=.36, ao=.3)
def duffel():
    """Waxed canvas holdall, half full and sagging, .58 x .32 x .30 m, strap trailing on the floor."""
    L, d, h = .54, .27, .25; top = lambda x: 1-.17*math.cos(x/L*math.pi*1.2)**2
    def sag(p): t = (p.z+h/2)/h; return Vector((p.x*(1+.02*(1-t)), p.y*(1.10-.20*t)+.004*math.sin(p.x*22), (p.z+h/2)*lerp(1, top(p.x+.05), smooth(t))+.006*noise.noise(p*9)*t))
    body = softbox((L, d, h), .095, (6, 1, 1), 'fabric_green', 2, (.012, .010, 0), sag); on = Surface(body); out = [body]
    P, N = on.hug([(-.245, 0, .23), (.245, 0, .23)], .0018, 13); out += _zipper(P, N, 'leather_brown', None, .024)
    end = on.pin(K.join([K.box((.030, .003, .036), (0, -.0015, 0), 'leather_brown'), K.box((.010, .006, .024), (0, -.005, -.006), 'brass')]), P[0], .001); out.append(end)
    for s in (-1, 1):                                           # ends bound in leather, D-rings, and two handles sewn right round the belly
        P, N = on.ring(s*(L/2-.040), 0, h*.45, 20, .0022); out.append(strap(P, N, .016, .0022, 'leather_brown', closed=True, sharp=60, laid=True))
        out.append(on.pin(K.box((.036, .004, .040), (0, -.001, 0), 'leather_brown'), (s*.30, 0, h*.60))); out.append(K.tube([(s*(L/2+.016), .012*math.cos(a), h*.60+.012*math.sin(a)) for a in [math.pi/3*k for k in range(6)]], .0024, 'brass', 5, closed=True))
        left = on.hug([(-.105, s*.12, .020), (-.105, s*.17, .100), (-.103, s*.13, .185)], .0004, 5); right = on.hug([(.103, s*.13, .185), (.105, s*.17, .100), (.105, s*.12, .020)], .0004, 5)
        up = (.285, .055) if s > 0 else (.312, .022); arch = [Vector((-.092, s*lerp(.100, up[1], .5), lerp(.20, up[0], .62))), Vector((-.055, s*up[1], up[0]-.006)), Vector((0, s*up[1], up[0]+.003)), Vector((.055, s*up[1], up[0]-.006)), Vector((.092, s*lerp(.100, up[1], .5), lerp(.20, up[0], .62)))]
        M = [Vector((0, s*.85, .5)), Vector((0, s*.5, .85)), Vector((0, s*.4, .9)), Vector((0, s*.5, .85)), Vector((0, s*.85, .5))]; out.append(strap(left[0]+arch+right[0], left[1]+M+right[1], .030, .0036, 'leather_brown', sharp=50))
    S = [(-.290, .0, .150), (-.312, -.05, .080), (-.300, -.13, .004), (-.18, -.205, .002), (-.02, -.185, .002), (.10, -.215, .002), (.22, -.19, .003), (.312, -.10, .012), (.306, -.03, .090), (.290, 0, .150)]
    out.append(strap(S, [(1, -.2, .1), (1, -.4, .5), (0, 0, 1), (0, 0, 1), (0, 0, 1), (0, 0, 1), (0, 0, 1), (-.5, -.4, 1), (-1, -.4, .4), (-1, -.2, .1)], .034, .0035, 'fabric_green', corner=.03, sharp=50))          # flat on the floor, turning up to the rings without a twist
    out.append(K.box((.085, .046, .010), (-.02, -.187, .0052), 'leather_brown', .003)); out.append(_nametag((.094, -.118, .232), (-24, 0, 8), 'leather_brown')); return K.join(out)

@prop('backpack_floor', lod=.36, ao=.3)
def backpack_floor():
    """Daypack sitting on the floor and leaning a little to one side, .33 x .27 x .47 m."""
    h = .45
    def shape(p): t = (p.z+h/2)/h; return Vector((p.x*(1.05-.22*smooth(max(0, t-.35)/.65))+.018*t*t, p.y*(1.10-.34*t*t)+.020*t, p.z+h/2))
    out = [softbox((.30, .165, h), .062, (2, 1, 3), 'fabric_grey', 2, (.004, .010, 0), shape)]; on = Surface(out[0])
    f = lambda p: Vector((p.x*(1.04-.14*(p.z+.13)/.26), p.y-.014*(.5-p.z/.26), p.z+.158)); out.append(K.xform(softbox((.252, .085, .265), .036, (2, 1, 2), 'fabric_grey', 2, (0, .014, 0), f), (0, -.092, 0)))
    front = Surface(out[1]); P, N = front.hug([(-.140, -.100, .130), (-.136, -.100, .240), (-.100, -.100, .300), (.100, -.100, .300), (.136, -.100, .240), (.140, -.100, .130)], .0014, 13); out += _zipper(P, N, pull=9)
    P, N = on.hug([(-.170, -.035, .150), (-.160, -.035, .330), (-.100, -.025, .470), (.120, -.025, .470), (.170, -.035, .330), (.176, -.035, .150)], .0014, 15); out += _zipper(P, N, pull=4)
    out.append(_carry(.095, .032, 'fabric_black', (.020, .058, .440), (-14, 0, 0), r=(.011, .0035), clip='fabric_black'))
    for s in (-1, 1):                                           # padded shoulder straps folded down the back, webbing tails on the floor
        S = [(s*.055+.016, .078, .420), (s*.070+.013, .118, .355), (s*.084+.008, .128, .240), (s*.098+.004, .124, .130), (s*.112, .104, .055)]; out.append(strap(S, [(0, 1, .7), (0, 1, .3), (0, 1, 0), (0, 1, -.2), (0, 1, -.6)], .056, .012, 'fabric_black', corner=.05, sharp=50))
        out.append(strap([(s*.112, .108, .058), (s*.128, .135, .012), (s*.150, .185, .002), (s*.140+.02, .240, .002)], [(0, 1, .6), (0, .6, 1), (0, 0, 1), (0, 0, 1)], .020, .0018, 'fabric_black', corner=.02)); out.append(K.box((.030, .012, .022), (s*.120, .126, .034), 'plastic_black', .002, rot=(-40, 0, 0)))
        g = .199 if s > 0 else .172; out.append(strap([(s*.136, -.064, .098), (s*lerp(.15, g, .8), -.034, .101), (s*g, .003, .102), (s*lerp(.15, g, .8), .040, .101), (s*.136, .072, .098)], [(s*.3, -1, 0), (s, -.5, 0), (s, 0, 0), (s, .5, 0), (s*.3, 1, 0)], .125, .0030, 'fabric_black', sharp=60))   # stretch side pocket
    out.append(K.xform(_bottle(.031, .215, cap='plastic_black', mat='steel', seg=10), (.160, .003, .030), (2, 3, 0))); out.append(front.pin(K.join([K.box((.054, .0016, .030), (0, 0, 0), 'leather_brown'), K.box((.032, .003, .005), (0, -.001, 0), 'plastic_silver')]), (0, -.17, .235), .0008))
    return rest(K.xform(K.join(out), rot=(0, 1.6, 0)))

def _bottle(r, h, cap, mat, seg=12):
    return K.join([K.lathe([(r*.9, 0), (r, .004), (r, h*.74), (r*.93, h*.80), (r*.60, h*.90), (r*.60, h*.93)], mat, seg, sharp=50), K.lathe([(r*.70, h*.90), (r*.70, h*.995), (r*.62, h), (0, h)], cap, seg)])

@prop('briefcase', lod=.4, ao=.3)
def briefcase():
    """Hard attache case standing by itself, .45 x .11 x .37 m."""
    w, d, h = .45, .105, .325; zc = h/2+.004; out = []
    for s in (-1, 1):
        o = softbox((w, d, h), .017, (4, [-1, -.12, .12, 1], 1), 'leather_black', 2, (0, .003, 0)); keep(o, lambda c: c.y*s > .003); out.append(K.xform(o, (0, 0, zc)))
    out += [girdle(w-.003, h-.003, .0165, .0100, .0038, 'alu', 2, centre=(0, zc)), girdle(w+.0045, h+.0045, .018, .0016, .0005, 'void_black', 2, centre=(0, zc))]
    for s in (-1, 1):                                           # combination latches and rubber feet
        x = s*.135; out += [K.box((.058, .034, .005), (x, -.016, zc+h/2+.002), 'brass', .0015), K.box((.034, .014, .006), (x-.004, -.022, zc+h/2+.006), 'brass'), K.xform(label('digits', .020, .0085), (x+.016, -.0333, zc+h/2+.0025), (-90+90, 0, 0)), K.box((.030, .050, .006), (s*.17, 0, .003), 'rubber_black')]
    out += [_carry(.140, .038, 'leather_black', (0, 0, zc+h/2+.002), r=(.013, .008), clip='brass')]
    keepers = softbox((w+.003, d+.003, h+.003), .0185, ([-1, -.87, .87, 1], 1, [-1, -.82, .82, 1]), 'alu', 2); keep(keepers, lambda c: abs(c.x) > w/2-.030 and abs(c.z) > h/2-.030 and abs(c.y) > .010); out.append(K.xform(keepers, (0, 0, zc)))
    return K.xform(K.join(out), (0, 0, 0), (1.2, 0, 0))

# ================================================================== bins
@prop('bin_trio', lod=.4, ao=.5)
def bin_trio():
    """Stainless recycling station, 1.24 x .42 x 1.02 m: paper slot, round hole for cans, square flap for the rest."""
    w, d = 1.24, .42; y0, y1, z0, z1 = -d/2, -d/2+.105, .79, 1.015; tilt = math.degrees(math.atan2(y1-y0, z1-z0)); H = math.hypot(y1-y0, z1-z0); out = [K.box((w-.06, d-.06, .07), (0, .01, .035), 'paint_dark')]
    side = [(y0, .07), (d/2, .07), (d/2, z1), (y1, z1), (y0, z0)]
    for s in (-1, 1): out.append(profile_yz(side, .012, 'steel', s*(w/2-.006), .002))
    X = (-.408, 0, .408); r = .078
    holes = [[(X[0]+x, H*.47+y) for x, y in K.rrect(.275, .050, .024, 3)], [(X[1]+x, H*.47+y) for x, y in circle(r, 20)], [(X[2]+x, H*.47+y) for x, y in K.rrect(.235, .150, .018, 2)]]
    face = K.extrude([(-w/2+.012, 0), (w/2-.012, 0), (w/2-.012, H), (-w/2+.012, H)], .003, 'steel', holes=[h[::-1] for h in holes]); K.shade(face, 35); out.append(K.xform(face, (0, y0+.002, z0), (90-tilt, 0, 0)))
    for h in holes:                                             # rolled lip around each opening, black depth behind it
        P = [Vector((x, y, .003)) for x, y in h]; lip = K.tube(P, .0045, 'chrome', 5, closed=True); cx = sum(p.x for p in P)/len(P); well = loft([[(cx+(p.x-cx)*k, H*.47+(p.y-H*.47)*k, z) for p in P] for k, z in ((1, .002), (.96, -.035))], 'void_black', caps=(1, 1)); well.data.flip_normals(); keep(well, lambda c: c.z < .0019)
        out.append(K.xform(K.join([lip, well]), (0, y0+.002, z0), (90-tilt, 0, 0)))
    out += [K.box((w-.024, d/2-y1, .004), (0, (y1+d/2)/2, z1-.002), 'steel'), K.box((w-.024, .004, z1-.07), (0, d/2-.002, (z1+.07)/2), 'paint_dark'), K.box((w-.024, .010, .012), (0, y1+.002, z1-.003), 'steel', .003)]
    for i, (x, name) in enumerate(zip(X, ('bin_paper', 'bin_plastic', 'bin_waste'))):
        out += [K.box((.400, .014, .690), (x, y0+.009, .432), 'steel', .003), K.box((.402, .003, .694), (x, y0+.018, .432), 'void_black'), label(name, .232, .148, (x, y0+.0015, .672))]
        out += [K.cyl(.0075, .004, (x+.165, y0+.002, .742), 'chrome', 10, rot=(90, 0, 0)), K.box((.0012, .001, .007), (x+.165, y0-.0025, .742), 'void_black')]
    out.append(K.box((w-.024, .006, .003), (0, y0+.006, z0-.004), 'void_black')); return K.join(out)

@prop('bin_round', lod=.45, ao=.4)
def bin_round():
    """Round steel bin with a black funnel lid and the edge of its liner showing, .36 x .74 m."""
    body = K.lathe([(.168, .055), (.172, .058), (.178, .655)], 'steel', 24); foot = K.lathe([(.160, 0), (.160, .055), (.168, .056)], 'rubber_black', 20)
    lid = K.lathe([(.181, .640), (.1835, .645), (.1835, .702), (.174, .725), (.158, .732), (.142, .726), (.104, .686), (.102, .640)], 'plastic_black', 24, sharp=50); rng = random.Random(4)
    hem = [.5+.28*math.sin(a+.8)+.20*math.sin(3*a+2.1)+.12*math.sin(7*a)+rng.uniform(-.05, .05) for a in [2*math.pi*i/30 for i in range(30)]]
    def bag(u, v): i = int(round(u*30)); a = 2*math.pi*i/30; h = hem[i % 30]; q = [.1795+.0035*(i % 2)+.002*h, .1845+.0015*(i % 2), .1842][int(v)]; z = [.626-.034*h, .641, .652][int(v)]; return (q*math.cos(a), q*math.sin(a), z)
    skirt = patch(30, [0, 1, 2], bag, 'plastic_grey', sharp=60); dark = K.cyl(.103, .002, (0, 0, .640), 'void_black', 16)
    ring = K.lathe([(.1035, .672), (.111, .6945), (.116, .6945)], 'plastic_grey', 18); return K.join([body, foot, lid, skirt, ring, dark])

# ================================================================== things people left behind
def _cup(lid=True, seg=18):
    """12 oz paper cup; open at the top when lid is off."""
    r0, r1, h = .0285, .0425, .108; R = lambda z: r0+(r1-r0)*z/h
    out = [K.lathe(([] if lid else [(0, .0012)])+[(r0-.0015, 0), (r0, .0005), (r1, h)]+([] if lid else [(r1+.0022, h+.0008), (r1+.0022, h+.0034), (r1-.0005, h+.0036)])+([] if lid else [(R(.012)-.0008, .012), (0, .012)]), 'paper', seg, sharp=50)]
    k = art('sleeve'); out.append(wrap(k, R(.026)+.0011, .026, .082, -180, 180, seg, R(.082)+.0011)); out.append(K.lathe([(R(.082)+.0011, .0820), (R(.082), .0820)], 'cardboard', seg))
    if lid: out.append(_cup_lid(seg, h))
    return K.join(out)

def _cup_lid(seg=16, z=0, flipped=False):
    """Moulded lid. A flipped one lies on its back: it shows its inside instead of the drinking side."""
    r = .0448; skirt = [(r-.0012, z-.0035), (r+.0006, z-.003), (r+.0006, z+.0045), (r-.0026, z+.0062), (r-.0042, z+.0138)]; f = lambda p: K.lathe(p, 'plastic_black', seg, sharp=50)
    if flipped: return K.join([f(skirt), f([(0, z+.0068), (r-.0085, z+.0070), (r-.0062, z+.0128), (r-.0034, z+.0052), (r-.0012, z-.0035)])])
    return K.join([f(skirt+[(r-.0068, z+.0140), (r-.0090, z+.0080), (0, z+.0078)]), K.box((.011, .0035, .0006), (0, -r+.0052, z+.0142), 'void_black')])

@prop('cup_paper', lod=.5, ao=.12, solid=False)
def cup_paper():
    """Takeaway coffee with lid and sleeve, 122 mm tall."""
    return _cup()

@prop('cup_tipped', lod=.5, ao=.12, solid=False)
def cup_tipped():
    """The same cup on its side, lid off, with what was left of the coffee."""
    lean = math.degrees(math.atan2(.0425-.0285, .108)); cup = K.xform(_cup(False, 16), (0, .055, .0318), (90-lean+.6, 0, 0)); cup = K.xform(cup, rot=(0, 0, 24)); rng = random.Random(8); n = 36
    rad = [.074+.030*math.sin(2*math.pi*i/n+.6)+.016*math.sin(4*math.pi*i/n+1.1)+.006*math.sin(10*math.pi*i/n+2.2)+.004*math.sin(18*math.pi*i/n) for i in range(n)]; u0, v0, u1, v1 = art('coffee'); V = [(0, 0, .0016)]; U = [((u0+u1)/2, (v0+v1)/2)]
    for k, z in ((.92, .0013), (1.0, .0002)):          # a meniscus, not a slab
        for i in range(n): a = 2*math.pi*i/n; V.append((rad[i]*k*math.cos(a), rad[i]*k*math.sin(a)*.86, z)); U.append((U[0][0]+(u1-u0)*.49*k*math.cos(a), U[0][1]+(v1-v0)*.49*k*math.sin(a)))
    F = [[0, 1+i, 1+(i+1) % n] for i in range(n)]+[[1+i, 1+n+i, 1+n+(i+1) % n, 1+(i+1) % n] for i in range(n)]; spill = K.from_data(V, F, 'decal', [[U[i] for i in f] for f in F], sharp=80); K.xform(spill, (.052, -.085, 0))
    # what is still in the cup: a level surface between the walls that slips over the rim and joins the puddle
    T = [(.040, .0128, .0078), (-.004, .0162, .0078), (-.048, .0172, .0074), (-.0555, .0165, .0058), (-.0640, .0215, .0016)]; tongue = patch([-1, -.55, .55, 1], range(5), lambda u, v: (u*T[int(v)][1], T[int(v)][0]-.004*(1-u*u)*(v > 2), T[int(v)][2]-.0004*(abs(u) > .9)), 'decal', art('coffee', .3, .3, .7, .7), flip=True, sharp=90); K.xform(tongue, rot=(0, 0, 24))
    lid = K.xform(_cup_lid(12, flipped=True), (.128, .022, .0143), (180, 0, 40)); return K.join([cup, spill, tongue, lid])

@prop('mug', lod=.5, ao=.12, solid=False)
def mug():
    """White stoneware mug, one mouthful of cold coffee left."""
    r, h = .0405, .094; pot = K.lathe([(r-.0075, 0), (r-.003, .002), (r, .009), (r, h-.003), (r-.0016, h), (r-.0040, h-.002), (r-.0044, .030)], 'ceramic_white', 20, sharp=60); line = K.lathe([(r+.0002, h-.0115), (r+.0002, h-.0070)], 'paint_blue', 20)
    ear = K.sweep([(.0036*math.cos(a), .0062*math.sin(a)) for a in [math.pi/3*k for k in range(6)]], [(r-.002, 0, .076), (r+.020, 0, .079), (r+.033, 0, .060), (r+.024, 0, .032), (r-.002, 0, .022)], 'ceramic_white', corner=.016, cseg=3, caps=False, sharp=80)
    u0, v0, u1, v1 = art('coffee'); C = circle(r-.0043, 20); top = K.from_data([(x, y, .0305) for x, y in C], [list(range(20))], 'decal', [[((u0+u1)/2+(u1-u0)*.48*x/r, (v0+v1)/2+(v1-v0)*.48*y/r) for x, y in C]], smooth=False)
    return K.join([pot, line, ear, top])

@prop('newspaper', lod=1, ao=.12, solid=False)
def newspaper():
    """Broadsheet folded to the front page, .37 x .275 m, read and put down."""
    w, d = .37, .275; f = lambda z, lift, seed: (lambda u, v: ((u-.5)*w, (v-.5)*d, z+lift*smooth((u-.55)/.45)*smooth((.62-v)/.62)+.0022*noise.noise(Vector((u*4, v*3, seed)))+.004*math.exp(-((u-.03)/.05)**2)))
    top = patch(6, 4, f(.0125, .020, 1), 'decal', art('news'), sharp=80); out = [top]
    for i, (z, lift, rot, dx, dy) in enumerate(((.0088, .010, -1.4, .004, -.005), (.0052, .004, 1.1, .007, .004), (.0020, .001, -.5, -.003, -.002))): out.append(K.xform(patch(4, 2, f(z, lift, i+3), 'paper', sharp=80), (dx, dy, 0), (0, 0, rot)))
    under = patch(4, 2, lambda u, v: ((u-.5)*w, (v-.5)*d, .0005), 'paper', flip=True)
    spine = patch(4, [0, 1, 2, 3], lambda u, v: ((u-.5)*w, d/2+[0, .003, .003, 0][int(v)], [.0125, .0100, .0035, .0008][int(v)]), 'paper', flip=False); return K.join(out+[under, outward(spine)])

@prop('magazine', lod=1, ao=.12, solid=False)
def magazine():
    """In-flight magazine; the glossy cover has started to lift."""
    w, d, t = .210, .278, .0052; cov = lambda s: (lambda u, v: ((u-.5)*w, (v-.5)*d, t+.0006+.017*max(0, u-.30)**2/.49*(1+.35*(v-.5))+s)); block = K.box((w-.003, d-.002, t), (-.0005, 0, t/2), 'paper')
    return K.join([block, sheet(6, 1, cov(.0004), 'decal', uv=art('mag')), patch(6, 1, lambda u, v: ((u-.5)*w, (v-.5)*d, .0004), 'laminate_dark', flip=True), K.box((.0012, d, t), (-w/2, 0, t/2+.0003), 'laminate_dark')])

@prop('book_open', lod=1, ao=.12, solid=False)
def book_open():
    """Paperback left open face up; one leaf has not decided which side to lie on."""
    w, d = .128, .195; out = []
    def leaf(s, z0, curve): return lambda u, v: (s*(u*w), (v-.5)*d, lerp(.0060, z0*(1-.50*u*u)+curve*math.sin(math.pi*min(1, u*1.25))**1.2*.009, 1-math.exp(-(u/.085)**1.6)))          # both halves dive into one gutter
    for s, z0 in ((-1, .016), (1, .021)):
        f = leaf(s, z0, 1); out.append(patch(6, 1, f, 'decal', art('book') if s > 0 else (art('book')[2], art('book')[1], art('book')[0], art('book')[3]), flip=s < 0, sharp=80))
        out.append(patch(5, [0, 1], lambda u, v: (s*u*w, -d/2, lerp(.0012, f(u, 0)[2], v)), 'paper', flip=s < 0)); out.append(patch(5, [0, 1], lambda u, v: (s*u*w, d/2, lerp(.0012, f(u, 0)[2], v)), 'paper', flip=s > 0)); out.append(patch(1, [0, 1], lambda u, v: (s*w, (u-.5)*d, lerp(.0012, f(1, 0)[2], v)), 'paper', flip=s < 0))
    a = art('book'); P = lambda u, v: (.0025+u*w*.62, (v-.5)*d, .0075+w*.60*math.sin(u*1.45)*(1-.10*v)); out += [patch(6, 1, P, 'decal', a, sharp=80), patch(6, 1, P, 'decal', (a[2], a[1], a[0], a[3]), flip=True, sharp=80)]
    out.append(K.box((2*w+.010, d+.006, .0016), (0, 0, .0008), 'leather_red')); return K.join(out)

@prop('bottle_water', lod=.5, ao=.15, solid=False)
def bottle_water():
    """Half-litre water bottle, two thirds drunk."""
    r = .0325; P = [(r*.80, 0), (r, .010), (r*.955, .029), (r, .042), (r*.955, .056), (r*.955, .112), (r, .119), (r*.98, .134), (r*.78, .156), (.0125, .180), (.0158, .1870), (.0125, .189)]
    cap = K.lathe([(.0146, .1892), (.0148, .2030), (.0136, .2045), (0, .2045)], 'plastic_blue', 12, sharp=50)
    return K.join([K.lathe(P, 'glass_clear', 16, sharp=60), wrap(art('water'), r*.955+.0007, .060, .110, -180, 180, 16), cap,
                   K.lathe([(r*.955+.0004, .110), (r*.955+.0004, .060)], 'paper', 16), K.lathe([(r*.95, .050), (0, .050)], 'glass_clear', 16)])          # back of the label, seen through the bottle, and the level of the water

@prop('phone_flat', lod=1, ao=.08, solid=False)
def phone_flat():
    """Phone lying face up with its lock screen lit: 3:14, missed calls from home."""
    b = puck((.0715, .1475, .0095, 3), [(.0016, 0), (0, .0016), (0, .0062), (.0014, .0078)], 'alu_dark', caps=(1, 0)); g = K.xform(K.extrude(K.rrect(.0688, .1448, .0082, 3), .0002, 'screen_black'), (0, 0, .0077))
    return K.join([b, g, K.xform(K.quad(.0645, .1317, uv=art('phone'), mat='decal_emit'), (0, 0, .0081), (-90, 0, 0))])

@prop('headphones', lod=.5, ao=.12, solid=False)
def headphones():
    """Over-ear headphones lying on their side, cable trailing off."""
    out = []; R = .078; hz = .040
    arc = [(R*math.sin(a)*1.0, R*math.cos(a)*1.12+.012, hz) for a in [math.radians(q) for q in range(-112, 113, 28)]]; out.append(strap(arc, [(x, (y-.012)/1.2, 0) for x, y, z in arc], .026, .0045, 'plastic_black', sharp=50)); pad = [(x*.955, (y-.012)*.955+.012, z) for x, y, z in arc[2:-2]]
    out.append(strap(pad, [(-x, -(y-.012), 0) for x, y, z in pad], .022, .006, 'leather_black', sharp=70))
    for s in (-1, 1):
        shell = K.lathe([(.0375, .001), (.0385, .006), (.0370, .014), (.028, .0195), (0, .021)], 'plastic_black', 12, sharp=60); cush = K.lathe([(.0385, .001), (.0395, -.007), (.0365, -.0150), (.029, -.0160), (.022, -.006)], 'leather_black', 12, sharp=80); cush.data.flip_normals()
        ring = K.lathe([(.0398, .0015), (.0402, .0062)], 'alu', 12); mesh = K.lathe([(0, -.0068), (.0225, -.0066)], 'fabric_black', 8)
        cup = K.xform(K.join([shell, cush, ring, mesh]), (s*.066, -.026, hz+.0005), (0, s*90, s*9)); out.append(cup); out.append(strap([(s*.0725, -.016, hz), (s*.083, -.018, hz), (s*.0895, -.026, hz)], (s*.6, .8, 0), .014, .0035, 'alu', sharp=50))
    C = [(-.088, -.050, .022), (-.098, -.075, .0025), (-.060, -.125, .0022), (.030, -.105, .0022), (.080, -.145, .0022), (.030, -.190, .0022), (-.040, -.170, .0022), (-.075, -.200, .0022)]; out.append(K.tube(C, .0014, 'rubber_black', 3, corner=.05, cseg=3)); out.append(K.cyl(.0032, .024, (-.075, -.200, .0032), 'plastic_black', 6, rot=(90, 0, -28))); return K.join(out)

@prop('passport', lod=1, ao=.08, solid=False)
def passport():
    """Passport, cover up, not quite closed."""
    w, d = .088, .125; f = lambda s: (lambda u, v: ((u-.5)*w, (v-.5)*d, .0046+.010*u*u+s)); b = K.box((w-.003, d-.003, .0036), (-.0008, 0, .0024), 'paper')
    return K.join([b, patch(4, 1, f(.0004), 'decal', art('passport'), sharp=80), patch(4, 1, f(0), 'paper', flip=True, sharp=80), K.box((w, d, .0006), (0, 0, .0003), 'leather_red'), K.box((.0010, d, .0046), (-w/2, 0, .0025), 'leather_red')])

@prop('boardingpass', lod=1, ao=.05, solid=False)
def boardingpass():
    """Boarding pass, 200 x 83 mm, with a slight curl from the printer."""
    return sheet(6, 1, lambda u, v: ((u-.5)*.200, (v-.5)*.083, .0010+.0065*(2*u-1)**2*(.7+.3*v)), 'decal', uv=art('bpass'), t=.0003)

def _shoe():
    """Right Derby shoe, toe towards -Y, .295 m long. The upper is one skin of rings that climb from the welt to the collar:
    steep at heel and sides, rolling over the toe box and up the instep. Facings, tongue, laces and toe cap lie on top of it."""
    P = [(0, 0), (-.021, .005), (-.031, .024), (-.034, .060), (-.034, .100), (-.0395, .140), (-.0475, .180), (-.0495, .210), (-.0445, .243), (-.0315, .270), (-.0135, .287), (.006, .2935), (.024, .2875), (.0375, .268), (.0450, .236), (.0465, .205), (.0420, .172), (.0335, .140), (.0305, .100), (.0320, .060), (.0300, .024), (.0205, .005)]
    M = [(0, .010, .088), (-.0115, .013, .087), (-.0205, .026, .081), (-.0255, .052, .070), (-.0265, .080, .066), (-.0240, .104, .073), (-.0145, .118, .085), (-.0105, .131, .083), (-.0095, .144, .0775), (-.0075, .154, .073), (-.0030, .159, .0705), (.0015, .160, .070), (.0060, .158, .0708), (.0095, .149, .075), (.0105, .136, .081), (.0145, .121, .0852), (.0235, .107, .076), (.0262, .084, .0675), (.0255, .056, .071), (.0205, .029, .081), (.0115, .013, .087), (.006, .0105, .088)]
    n = len(P); top = lambda y: .0125+.0175*(1-smooth((y-.060)/.110))+.0065*smooth((y-.205)/.09)          # height of the feather edge: heel, waist, ball, toe spring
    A = {0: (0, -.05, -.05, .06, .30, .66, 1), 1: (0, .004, .040, .135, .34, .68, 1)}; B = {0: (0, .16, .38, .60, .80, .92, 1), 1: (0, .20, .41, .50, .585, .765, 1)}; rings = []
    for k in range(7):
        r = []
        for (x, y), (mx, my, mz) in zip(P, M): f = smooth((y-.115)/.140); a, b = lerp(A[0][k], A[1][k], f), lerp(B[0][k], B[1][k], f); z0 = top(y); r.append((lerp(x, mx, a), -(lerp(y, my, a)-.1475), lerp(z0, mz, b)))
        rings.append(r)
    rings.append([(x*.93, -(y+(.0016 if y < .02 else 0)-.1475), z-.0035) for x, y, z in M]); rings.append([(x*1.02, -(lerp(y, .09, .06)-.1475), .036) for x, y, z in M])
    up = loft(rings, 'leather_brown', caps=(0, 1), sharp=75); K.set_mat(up, 'leather_tan', range(7*n, len(up.data.polygons))); skin = Surface(up); out = [up]
    Q = [(x, -(y-.1475)) for x, y in P][::-1]; cc = Q if sum(a[0]*b[1]-b[0]*a[1] for a, b in zip(Q, Q[1:]+Q[:1])) > 0 else Q[::-1]; T = lambda y: top(.1475-y); ring = lambda d, h: [(x, y, T(y)+h) for x, y in inset(cc, d)]
    r0 = [(x, y, max(z, 0)) for x, y, z in ring(.0030, -.0125)]; out.append(loft([r0, ring(-.0018, -.0095), ring(-.0026, -.0015), ring(.0030, .0008)], 'leather_black', caps=(0, 0), sharp=50))                 # welted sole
    toe = min(range(n), key=lambda i: r0[i][1]); out.append(K.from_data(r0, [list(dict.fromkeys([(toe+k) % n, (toe-k) % n, (toe-k-1) % n, (toe+k+1) % n])) for k in range(n//2)], 'leather_black', None, sharp=50))          # tread in strips from side to side, so it follows the arch
    hb = [p for p in inset(cc, .0005) if p[1] > .085]; j = next((i for i in range(len(hb)) if (Vector(hb[i])-Vector(hb[i-1])).length > .05), 0); hb = hb[j:]+hb[:j]; out.append(puck(hb, [(.0015, 0), (0, .002), (0, .0190)], 'leather_black', caps=(1, 0), sharp=50))                 # stacked heel
    S = lambda x, y: (x, -(y-.1475), .20)
    def on(x, y, h=0):                                           # drop a point onto the vamp from above
        q, nr = skin.bvh.ray_cast(Vector(S(x, y)), Vector((0, 0, -1)))[:2]
        if q is None: q, nr = skin.bvh.find_nearest(Vector((x, -(y-.1475), .065)))[:2]
        return q+nr*h
    for s in (-1, 1):                                           # eyelet facings
        E = [(.0100, .1530), (.0112, .1405), (.0122, .1290), (.0165, .1185)]; O = [(.0190, .1640), (.0260, .1450), (.0285, .1270), (.0290, .1130)]
        def face(u, v): i = min(2, int(v)); g = v-i; a, b = Vector(E[i]).lerp(Vector(E[i+1]), g), Vector(O[i]).lerp(Vector(O[i+1]), g); q = a.lerp(b, max(0, min(1, u))); return on(s*q.x+.0008, q.y, (.0016 if 0 < u < 1 else .0002))
        out.append(patch([0, .08, .55, .92, 1], range(4), face, 'leather_brown', flip=s < 0, sharp=60))
    tg = lambda u, v: ((u-.5)*lerp(.020, .043, v)+.0010, -(lerp(.163, .100, v)-.1475), lerp(.0665, .1000, v**.9)-.010*(2*u-1)**2*lerp(.4, 1, v)); out += [patch(4, 3, tg, 'leather_brown', sharp=80), patch(4, 3, lambda u, v: Vector(tg(u, v))-Vector((0, .002, .0015)), 'leather_tan', flip=True, sharp=80)]
    for y in (.1235, .1330, .1425, .1515):                       # flat waxed laces, straight bars
        z = tg(.5, (.163-y)/.063)[2]; a, b = on(-.0165, y+.001, .0012), on(.0180, y+.001, .0012); m0, m1 = Vector((-.0085, a.y+.0006, z+.0025)), Vector((.0100, a.y+.0006, z+.0025)); out.append(strap([a, m0, m1, b], (0, .25, 1), .0042, .0016, 'fabric_black', sharp=80, laid=True))
    q, nr = [], []                                              # toe cap: the edge of its leather, found by rays fanned round the last, so it runs unbroken from welt to welt
    for i in range(21):
        a = math.radians(-87+8.7*i); d = Vector((math.sin(a), 0, math.cos(a))); h, hn = skin.bvh.ray_cast(Vector((-.001, .1475-.2120-.0200*math.cos(a), .021))+d*.15, -d)[:2]
        if h is not None: q.append(h+hn*.0008); nr.append(hn)
    m = len(q)-1; across = [nr[i].cross(q[min(i+1, m)]-q[max(i-1, 0)]).normalized() for i in range(m+1)]; out.append(patch(range(m+1), [-1, 1], lambda u, v: q[int(u)]+across[int(u)]*v*.0010, 'leather_black', sharp=80))
    return K.join(out)

@prop('shoes_pair', lod=.45, ao=.15, solid=False)
def shoes_pair():
    """Brown Derbies placed neatly side by side, as if beside a bed."""
    a = _shoe(); b = K.copy(a, (.060, -.002, 0), (0, 0, 2.0), (-1, 1, 1)); K.xform(a, (-.058, .003, 0), (0, 0, -1.4)); return K.join([a, b])

@prop('umbrella_folded', lod=.5, ao=.15, solid=False)
def umbrella_folded():
    """Long black umbrella, rolled and buttoned, lying along X. .90 m."""
    n = 16; prof = [(-.300, .0085, 0), (-.294, .020, .1), (-.24, .0275, .45), (-.10, .0265, .62), (.08, .0215, .75), (.24, .0145, .88), (.335, .0065, 1)]; rings = []
    for x, r, tw in prof:
        ring = []
        for i in range(n): a = 2*math.pi*i/n-tw*2.6; q = r*(1.0 if i % 2 == 0 else .70); ring.append((x, q*math.cos(a), q*math.sin(a)+.0285))
        rings.append(ring)
    cloth = loft(rings, 'fabric_black', sharp=75); shaft = K.tube([(-.42, 0, .0285), (-.29, 0, .0285)], .0050, 'steel_dark', 7, caps=False); tip = K.xform(K.lathe([(.0065, 0), (.0062, .038), (.0040, .072), (.0030, .078), (0, .079)], 'steel', 8), (.333, 0, .0285), (0, 90, 0))
    hook = lengthways(K.tube([(-.395, 0, .0285), (-.500, 0, .0285), (-.548, .010, .0285), (-.560, .048, .0285), (-.535, .082, .0285), (-.490, .078, .0285)], .0105, 'wood_walnut', 7, corner=.032, cseg=2)); ferr = K.xform(K.lathe([(.0110, 0), (.0118, .002), (.0118, .017)], 'brass', 9), (-.412, 0, .0285), (0, 90, 0))
    band = K.xform(K.lathe([(.0250, -.008), (.0285, -.006), (.0285, .006), (.0250, .008)], 'fabric_black', 12), (-.13, 0, .0285), (0, 90, 0)); return K.join([cloth, shaft, tip, hook, ferr, band, K.cyl(.005, .003, (-.13, -.0280, .0320), 'chrome', 8, rot=(90, 0, 0))])

@prop('toy_plane', lod=.5, ao=.12, solid=False)
def toy_plane():
    """A child's die-cast airliner, .19 m, resting on its belly and one wing tip."""
    n = 12; S = [(-.095, .0008, -.0010), (-.0915, .0062, -.0012), (-.083, .0108, -.0004), (-.066, .0135, 0), (-.010, .0138, 0), (.040, .0130, .0006), (.070, .0088, .0036), (.092, .0032, .0074), (.095, .0010, .0084)]
    body = loft([[(r*math.cos(a), y, z+r*1.04*math.sin(a)) for a in [2*math.pi*i/n for i in range(n)]] for y, r, z in S], 'paint_white', sharp=70); out = [body]
    for s in (-1, 1): out.append(patch([-.066, -.010, .040], [0, 30], lambda u, v: (s*(q := dict(((-.066, .0137), (-.010, .0140), (.040, .0132)))[u])*math.cos(math.radians(v)), u, .0006*(u > 0)+q*1.04*math.sin(math.radians(v))), 'decal', art('toywin'), flip=s < 0, sharp=80))          # window band on the upper side facet
    wing = [(.006, -.022), (.034, -.006), (.098, .030), (.098, .040), (.034, .018), (.006, .022)]; tail = [(.003, .066), (.036, .084), (.036, .092), (.003, .086)]
    for s in (-1, 1):
        for P, t, z, up in ((wing, .0034, -.006, 7), (tail, .0022, .006, 5)): Q = [(s*x, y) for x, y in P]; o = K.extrude(Q, t, 'alu' if P is wing else 'paint_white', bev=.0008*(P is wing)); out.append(K.xform(o, (0, 0, z), (0, -s*up, 0)))
        out += [K.lathe([(0, -.0075), (.0038, -.008), (.0056, -.010), (.0058, .005), (.0028, .013), (0, .0125)], 'paint_red', 7, (s*.036, -.004, -.0120), (90, 0, 0)), K.box((.002, .014, .005), (s*.036, .002, -.0062), 'alu')]
    fin = profile_yz([(.062, .006), (.082, .040), (.093, .040), (.090, .008)], .0024, 'paint_red', 0, .0007); out += [fin, K.box((.0142, .006, .0052), (0, -.0835, .0060), 'screen_black', .001, rot=(28, 0, 0))]
    return rest(K.xform(K.join(out), rot=(1.5, 5.5, 22)))

@prop('glasses', lod=.6, ao=.08, solid=False)
def glasses():
    """Reading glasses standing open on their rims, lenses towards -Y."""
    out = []; O = [(.0252, .0095), (.0245, -.0040), (.0185, -.0155), (.0050, -.0200), (-.0110, -.0180), (-.0205, -.0090), (-.0240, .0040), (-.0215, .0145), (-.0100, .0187), (.0050, .0190), (.0195, .0168)]          # panto shape, outer side at +x
    L = [(p.x, p.y) for p in _curve([(*q, 0) for q in O+O[:1]], 16, .012)[:-1]]
    for s in (-1, 1):
        R = [Vector((s*(.0335+x), .0010+.0022*(x/.025)**2, y+.0216)) for x, y in L]; out.append(K.tube(R, .0021, 'plastic_black', 4, closed=True)); f = list(range(len(L))); q = K.from_data(R, [f if s > 0 else f[::-1]], 'glass_clear', None, smooth=False)
        if q.data.polygons[0].normal.y > 0: q.data.flip_normals()
        out += [q, K.xform(K.copy(q), (0, .0008, 0))]; out[-1].data.flip_normals(); U = [(s, -.6, 0), (s, -.3, 0)]+[(s, 0, 0)]*4
        out.append(strap([(s*.0575, .0030, .0310), (s*.0650, .0070, .0310), (s*.0668, .045, .0300), (s*.0655, .098, .0285), (s*.0635, .122, .0200), (s*.0620, .138, .0050)], U, .0062, .0024, 'plastic_black', sharp=50))
    out.append(K.tube([(-.0095, .0015, .0285), (-.004, .0005, .0320), (.004, .0005, .0320), (.0095, .0015, .0285)], .0021, 'plastic_black', 5)); return rest(K.join(out))

# ================================================================== cloth
# A small position-based cloth solver. Props are also built in the middle of light bakes, inside scenes full of other
# objects, so Blender's own simulation (which needs a timeline and scene-wide colliders) is not an option here.
def _colour(E, n):
    """Split edges into groups that share no vertex, so that each group can be solved in one vector operation."""
    import numpy as np
    used = [0]*n; groups = []
    for k, (i, j) in enumerate(E):
        c = 0; m = used[i] | used[j]
        while m >> c & 1: c += 1
        used[i] |= 1 << c; used[j] |= 1 << c
        while len(groups) <= c: groups.append([])
        groups[c].append(k)
    return [np.array(g) for g in groups]

def _weave(nu, nv, wrap_u=False, shear=.35, bend=.12, base=0, bend_u=None):
    """Edges of an nu x nv vertex grid as (i, j, stiffness): threads, diagonals, and two-cell spans that resist bending."""
    E = []; at = lambda i, j: base+j*nu+(i % nu)
    for j in range(nv):
        for i in range(nu):
            for di, dj, k in ((1, 0, 1), (0, 1, 1), (1, 1, shear), (-1, 1, shear), (2, 0, bend if bend_u is None else bend_u), (0, 2, bend)):
                a, b = i+di, j+dj
                if b < nv and (wrap_u or 0 <= a < nu): E.append((at(i, j), at(a, b), k))
    return E

def settle(P, flat, E, solid, under=None, pins=None, steps=170, iters=12, thick=.005, grip=.45, damp=.975):
    """Let cloth fall into place. P = start positions, flat = positions that define the thread lengths, E = edges from
    _weave() (a negative stiffness -d keeps two points at least d metres apart), solid(points) = signed distance to the furniture, under = [(vertices, faces)] of layers already at rest,
    whose normals point towards this one, pins = {index: position}."""
    import numpy as np
    P = np.array(P, float); flat = np.array(flat, float); n = len(P); I = np.array([e[0] for e in E]); J = np.array([e[1] for e in E]); S = np.array([e[2] for e in E], float); L = np.linalg.norm(flat[I]-flat[J], axis=1)
    L = np.where(S < 0, -S, L); G = [(I[g], J[g], L[g], np.where(S[g] < 0, 1, S[g])[:, None]*.5, (S[g] < 0)[:, None]) for g in _colour([(e[0], e[1]) for e in E], n)]; old = P.copy(); fall = np.array([0, 0, -9.8/60**2]); free = np.ones((n, 1)); pi = pp = None
    if pins: pi = np.array(list(pins)); pp = np.array([pins[i] for i in pi], float); free[pi] = 0
    trees = [BVHTree.FromPolygons([Vector(v) for v in V], F) for V, F in (under or [])]
    def push(Q, before):
        d = solid(Q); m = np.nonzero(d < thick)[0]
        if len(m):
            q = Q[m]; e = 1e-4; g = np.stack([solid(q+np.eye(3)[a]*e)-d[m] for a in range(3)], 1); g /= np.linalg.norm(g, axis=1, keepdims=True)+1e-9
            q = q+g*(thick-d[m])[:, None]; s = q-before[m]; s -= g*(s*g).sum(1, keepdims=True); Q[m] = q-s*grip
        for t in trees:
            for i in range(n):
                h, nr, _, dist = t.find_nearest(Vector(Q[i]), .06)
                if h is not None:
                    c = (Vector(Q[i])-h).dot(nr)
                    if c < thick: w = nr*(thick-c); s = Vector(Q[i])+w-Vector(before[i]); s -= nr*s.dot(nr); Q[i] = Vector(Q[i])+w-s*grip
        return Q
    for k in range(steps):
        v = (P-old)*damp; sp = np.linalg.norm(v, axis=1, keepdims=True); v *= np.minimum(1, .012/np.maximum(sp, 1e-9)); old = P.copy(); P = P+(v+fall)*free
        for it in range(iters):
            for i, j, l, s, apart in G:
                d = P[j]-P[i]; r = np.linalg.norm(d, axis=1, keepdims=True)+1e-9; wi, wj = free[i], free[j]; e = 1-l[:, None]/r; c = d*np.where(apart, np.minimum(e, 0), e)*s*2/np.maximum(wi+wj, 1e-9); P[i] += c*wi; P[j] -= c*wj
        P = push(P, old)
        if pi is not None: P[pi] = pp
    return P

def _slab(P, a, b, half, thick, x=0, sag=0, r=.012):
    """Distance to a padded board whose face runs from a to b in (y, z), lying below/behind the left of that direction."""
    import numpy as np
    a, b = np.array(a), np.array(b); L = np.linalg.norm(b-a); d = (b-a)/L; n = np.array([-d[1], d[0]]); q = P[:, 1:]-a; s = q@d; h = q@n; u = np.clip(np.abs(P[:, 0]-x)/half, 0, 1)
    if sag: h = h+sag*(1-u*u)*np.sin(np.pi*np.clip(s/L, 0, 1))
    k = np.stack([np.abs(P[:, 0]-x)-half, np.abs(s-L/2)-L/2, np.abs(h+thick/2)-thick/2], 1)+r; return np.linalg.norm(np.maximum(k, 0), axis=1)+np.minimum(k.max(1), 0)-r

def _seat_solid(P):
    """What coats and papers lie on: pads of a seat4 seat centred on x = 0, its arms, the neighbours' backs, the floor."""
    import numpy as np
    D = [P[:, 2], _slab(P, (-.363, .4530), (.110, .3725), .30, .050, sag=.013, r=.020), _slab(P, (.128, .372), (.3185, .853), .90, .046, sag=.0)]
    for s in (-1, 1): D += [_slab(P, (-.262, .6225), (.210, .6225), .023, .018, s*.295, r=.007), _slab(P, (-.232, .405), (-.262, .604), .016, .010, s*.295, r=.004)]
    return np.min(D, axis=0)

_BACK_LINE = [(.395, .800), (.372, .858), (.338, .876), (.3105, .846), (.143, .424), (.088, .392), (-.338, .4580), (-.370, .447), (-.383, .410), (-.384, .10)]
def _down_the_seat(s, h=0):
    """Point and normal (y, z) at arc length s below the top edge of the seat back, following back, pad and front edge."""
    L = _run([[(0, *q)] for q in _BACK_LINE]); s += L[2]; i = next((i for i in range(1, len(L)) if L[i] >= s), len(L)-1); a, b = Vector(_BACK_LINE[i-1]), Vector(_BACK_LINE[i]); d = (b-a).normalized(); n = Vector((d.y, -d.x)); q = a+d*(s-L[i-1])+n*h; return q, n

_COAT = {}
def _coat_cloth():
    """The three simulated layers of the coat, computed once per process: grids of points plus their pattern coordinates."""
    if _COAT: return _COAT
    nz = lambda a, b, k: noise.noise(Vector((a*7, b*6, k))); LEN = 1.13; half = lambda b: lerp(.235, .272, smooth(b/.30)); up = Vector((0, -.6, .8))
    rows = [0, .040, .090, .15, .22, .29, .355, .405, .45, .49, .53, .575, .645, .72, .80, .88, .925, .950, .973, .996, 1.019, 1.05, LEN]; nv = len(rows)          # closer together where the cloth has to turn a corner
    grid = lambda k, nu, nv: [[k+j*nu+i, k+j*nu+i+1, k+(j+1)*nu+i+1, k+(j+1)*nu+i] for j in range(nv-1) for i in range(nu-1)]
    def facing(V, F): return [f if (Vector(V[f[1]])-Vector(V[f[0]])).cross(Vector(V[f[3]])-Vector(V[f[0]])).dot(up) > 0 else f[::-1] for f in F]
    def folds(a, b, s):                                         # compression folds in the lap, drag lines from the armpit, flutes in the skirt
        lap = .022*math.exp(-((b-.455)/.085)**2)*max(0, math.sin(2*math.pi*(b-.455)/.082+a*5*s+1.3+1.5*nz(a*.5, .3, 8+s))); drag = .011*max(0, math.sin((b-.2+abs(a)*1.35)*2*math.pi/.125))*smooth((b-.08)/.12)*(1-smooth((b-.36)/.10)); skirt = .012*smooth((b-.60)/.25)*(.5+.5*math.sin(2*math.pi*a/.128+s*1.2+3*nz(0, b*.3, s)))
        return lap+drag+skirt
    # back panel, lining upwards: neck at the top edge of the seat back, hem over the front of the seat
    nu = 9; flat, P = [], []
    for b in rows:
        for i in range(nu):
            u = 2*i/(nu-1)-1; a = u*half(b); drop = .050*max(0, abs(u)-.30)/.70*max(0, 1-b/.20); flat.append((a, b+drop, 0)); q, n = _down_the_seat((b+drop)*.955, .012+.012*abs(nz(a, b, 1))); P.append((a*.985, q.x, q.y+.004*nz(a, b, 2)))
    B = settle(P, flat, _weave(nu, nv), _seat_solid, pins={i: P[i] for i in range(nu)}, thick=.006); F0 = facing(B, grid(0, nu, nv)); _COAT['back'] = (B, nu, nv)
    # front panels, sewn to the back along sides and shoulders, fallen half open; the neck edge is cut away to the first button
    mu = 8; flat, P, E, pins = [], [], [], {}; wide = lambda b, s: lerp(.152, .268 if s < 0 else .222, smooth(b/.40))*(1+.05*math.sin(b*9+s))
    for s in (-1, 1):
        base = len(P); E += _weave(mu, nv, base=base)
        for j, b in enumerate(rows):
            side = Vector(B[j*nu+(0 if s < 0 else nu-1)]); w = wide(b, s); q, n = _down_the_seat(b*.95)
            for i in range(mu):
                t = i/(mu-1); a = s*(half(b)-t*w); lift = .020+.040*math.sin(math.pi*min(1, t*1.1))*(1+.6*nz(a, b, 4+s)); flat.append((s*(half(b)-t*(w+.012)), b, 0)); k = side.lerp(Vector((s*(half(b)*.985-w), q.x, q.y)), t); P.append((k.x, k.y+n.x*lift, k.z+n.y*lift))
                if i == 0: pins[base+j*mu] = (k.x, k.y+n.x*.007, k.z+n.y*.007)
                elif j == 0: c = (k.x/half(0)+1)/2*(nu-1); m = max(0, min(nu-2, int(c))); pins[base+i] = tuple(Vector(B[m]).lerp(Vector(B[m+1]), c-m)+Vector((0, n.x, n.y))*.009)
    F = settle(P, flat, E, _seat_solid, [(B, F0)], pins, thick=.007); F1 = facing(F, grid(0, mu, nv)+grid(mu*nv, mu, nv)); N = [Vector() for _ in F]
    for f in F1:
        q = (Vector(F[f[1]])-Vector(F[f[0]])).cross(Vector(F[f[3]])-Vector(F[f[0]]))
        for i in f: N[i] += q
    for k in range(len(F)): s = -1 if k < mu*nv else 1; t = (k % mu)/(mu-1); F[k] = Vector(F[k])+N[k].normalized()*folds(flat[k][0], flat[k][1], s)*min(1, t*4)
    _COAT.update(front=(F, mu, nv), rows=rows, wide=wide)
    # sleeves: tubes from the shoulder; one is caught on the arm rest, the other lies in the lap
    ru, rv = 8, 13; flat, P, E, pins = [], [], [], {}; r_at = lambda t: lerp(.073, .055, t)
    paths = [[(-.215, .268, .770), (-.272, .185, .715), (-.293, .075, .668), (-.295, -.120, .664), (-.293, -.235, .655), (-.300, -.325, .570)], [(.215, .268, .770), (.258, .160, .655), (.232, .060, .530), (.150, -.060, .492), (.055, -.150, .495), (-.045, -.215, .500)]]
    for k, path in enumerate(paths):
        base = len(P); C = K.fillet([Vector(p) for p in path], .10, 4); L = _run([[p] for p in C]); side = Vector((1, 0, 0))
        for j in range(rv):
            q = L[-1]*j/(rv-1); i = next(i for i in range(1, len(L)) if L[i] >= q-1e-9); c = C[i-1].lerp(C[i], (q-L[i-1])/(L[i]-L[i-1])); d = (C[i]-C[i-1]).normalized(); side = (side-d*side.dot(d)).normalized(); v = side.cross(d).normalized(); v = -v if v.z-v.y*.6 < 0 else v; r = r_at(j/(rv-1))
            for i in range(ru):
                a = 2*math.pi*i/ru; P.append(tuple(c+side*(r*1.12*math.cos(a))+v*(r*.62*math.sin(a)+.018))); flat.append((r*1.21*math.cos(a), r*.66*math.sin(a), .66*j/(rv-1)))
                if j == 0: pins[base+i] = tuple(c+side*(r*1.05*math.cos(a))+v*(r*.34*math.sin(a)+.016))
            if k == 0 and j in (6, 8, 10): pins[base+j*ru+6] = (-.295, c.y, .6305)          # wool does not slip on urethane
        E += _weave(ru, rv, True, base=base, bend_u=.10)+[(base+j*ru+i, base+j*ru+i+ru//2, .08 if j < rv-2 else .25) for j in range(rv) for i in range(ru//2)]
    S = settle(P, flat, E, _seat_solid, [(B, F0), (F, F1)], pins, thick=.006, steps=150)
    for k in (0, 1):                                            # cloth gathers in the bend of the elbow
        for j in range(1, rv-1):
            R = [Vector(S[k*ru*rv+j*ru+i]) for i in range(ru)]; c = sum(R, Vector())/ru; g = .10*math.exp(-((j-6.0)/2.6)**2)
            for i in range(2, 7) if k == 0 else range(ru): S[k*ru*rv+j*ru+i] = c+(R[i]-c)*(1+g*math.sin(j*2.4+i*.9+k*1.7)+.05*nz(j*.05, i*.09, 20+k))
    _COAT['sleeve'] = (S, ru, rv, r_at); return _COAT

@prop('coat_on_seat', lod=.4, ao=.3, solid=False)
def coat_on_seat():
    """Camel wool overcoat that somebody has slipped out of without getting up. Modelled in the coordinates of a seat4 seat
    centred on x = 0: place it at the seat's position plus SEAT_X[i], with the seat's rotation."""
    C = _coat_cloth(); wool, lining = 'fabric_tan', 'fabric_navy'; out = []; UP = Vector((0, -.6, .8)); rows, wide = C['rows'], C['wide']
    def cloth(V, nu, nv, mat, base=0, closed=False):
        m = nu if closed else nu-1; F, U = [], []; G = [[Vector(V[base+j*nu+i]) for i in range(nu)] for j in range(nv)]; su = _run([[r[i % nu] for r in G] for i in range(m+1)]); sv = _run(G)
        for j in range(nv-1):
            for i in range(m): k = (i+1) % nu; F.append([j*nu+i, j*nu+k, (j+1)*nu+k, (j+1)*nu+i]); U.append([(su[i], sv[j]), (su[i+1], sv[j]), (su[i+1], sv[j+1]), (su[i], sv[j+1])])
        o = K.from_data([p for r in G for p in r], F, mat, U, 'cloth', sharp=180)
        if closed: outward(o, 180)
        elif sum(f.normal.dot(UP)*f.area for f in o.data.polygons) < 0: o.data.flip_normals()
        return o, G
    B, nu, nv = C['back']; o, G0 = cloth(B, nu, nv, lining); back = o
    F, mu, _ = C['front']; panels = [cloth(F, mu, nv, wool, k*mu*nv) for k in (0, 1)]
    for o, G in panels: slim(o, .64, 180)
    # turned edge down each front: a rolled strip that gives the wool its thickness, then the facing that disappears inside
    def at(k, w, b):                                            # point and normal on front k, w metres in from its open edge, b metres below the neck
        G = panels[k][1]; j = max(0, min(nv-2, next((i for i in range(1, nv) if rows[i] >= b-1e-9), nv-1)-1)); f = (b-rows[j])/(rows[j+1]-rows[j]); s = -1 if k == 0 else 1; t = max(0, min(1, 1-w/(wide(b, s)+.012)))*(mu-1); i = min(mu-2, int(t)); g = t-i
        P = lambda i, j: G[j][i]; p = P(i, j).lerp(P(i+1, j), g).lerp(P(i, j+1).lerp(P(i+1, j+1), g), f); n = (P(i+1, j)-P(i, j)).cross(P(i, j+1)-P(i, j)); n = n if n.dot(UP) > 0 else -n; return p, n.normalized()
    for k, (o, G) in enumerate(panels):
        s = -1 if k == 0 else 1; E = [r[-1] for r in G]; I = [r[-2] for r in G]; N = [at(k, .0, b)[1] for b in rows]; D = [(e-i).normalized() for e, i in zip(E, I)]
        T = [[e, e+d*.003-n*.006, e-d*.040-n*.010][q] for q in range(3) for e, d, n in zip(E, D, N)]
        t = patch(range(nv), range(3), lambda u, v: T[int(v)*nv+int(u)], wool, sharp=180); t.data.flip_normals() if sum(t.data.polygons[j].normal.dot(D[j]) for j in range(nv-1)) < 0 else None; out.append(t)
        H = G[-1]; h = patch(range(mu), range(3), lambda u, v: H[int(u)]+[Vector((0, 0, 0)), Vector((0, .003, -.004)), Vector((0, .010, .035))][int(v)], wool, sharp=180); h.data.flip_normals() if h.data.polygons[2].normal.z > 0 else None; out.append(h)
        # lapel, folded back along the line from the neck to the first button
        W = lambda b: .100*smooth((b+.015)/.075)*(1-smooth((b-.10)/.30)*.98) if b < .40 else .002; bs = [.045, .075, .105, .150, .205, .265, .33, .395]; us = [(0, -.001), (.035, .0085), (.10, .0120), (.55, .0085), (1, .0065), (1.02, .001)]
        def lap(u, v): b = bs[int(v)]; f, h = us[int(u)]; w = W(b)*f+(.012*(1-v/7) if f >= 1 and v < 2 else 0); p, n = at(k, w, b); return p+n*h
        q = patch(range(6), range(8), lap, wool, sharp=100); q.data.flip_normals() if sum(f.normal.dot(UP) for f in q.data.polygons) < 0 else None; out.append(q)
        # pocket flap across the hip
        def flap(u, v): a, b, h = lerp(.075, .195, u), .655+[0, .006, .055, .058][int(v)]+.012*u, [.001, .0065, .0055, .0005][int(v)]; p, n = at(k, a if k == 0 else a*.92, b); return p+n*h
        q = patch(3, range(4), flap, wool, sharp=60); q.data.flip_normals() if sum(f.normal.dot(UP) for f in q.data.polygons) < 0 else None; out.append(q)
    for b in (.425, .535, .645):                                 # buttons on the wearer's right front
        p, n = at(0, .030, b); q = K.lathe([(.0128, 0), (.0122, .0038), (0, .0030)], 'plastic_black', 7, sharp=60); q.data.transform(Matrix.Translation(p+n*.001) @ Vector((0, 0, 1)).rotation_difference(n).to_matrix().to_4x4()); out.append(q)
    # collar: stands behind the neck, folds over and falls on the shoulders
    def edge(k, w, b, h): p, n = at(k, w, b); return p+n*h
    c0 = lambda k, s: [[edge(k, .004, .085, .004), edge(k, .010, .085, .0165), edge(k, .050, .088, .0150), edge(k, .092, .088, .0125), edge(k, .094, .088, .002)], [edge(k, .002, .020, .006), edge(k, .004, .012, .0260), edge(k, .045, .020, .0230), edge(k, .088, .042, .0145), edge(k, .088, .044, .004)]]
    mid = lambda s: [[Vector((s*.062, .348, .886)), Vector((s*.072, .366, .922)), Vector((s*.106, .380, .908)), Vector((s*.138, .388, .872)), Vector((s*.134, .386, .869))], [Vector((s*.026, .356, .886)), Vector((s*.029, .377, .932)), Vector((s*.042, .402, .912)), Vector((s*.056, .422, .862)), Vector((s*.054, .416, .860))]]
    R_ = c0(0, -1)+mid(-1)+mid(1)[::-1]+c0(1, 1)[::-1]; m = len(R_); R2 = []                # one more station between each pair keeps the roll round
    for i in range(m-1): a, b, c, d = R_[max(i-1, 0)], R_[i], R_[i+1], R_[min(i+2, m-1)]; R2 += [b, [(q*9+r*9-p-t)/16 for p, q, r, t in zip(a, b, c, d)]]
    R2.append(R_[-1]); col = patch(range(len(R2)), range(5), lambda u, v: R2[int(u)][int(v)], wool, sharp=100); col.data.flip_normals() if sum(f.normal.dot(Vector((0, .3, 1))) for f in col.data.polygons) < 0 else None; out.append(col)
    inner = K.copy(col); inner.data.flip_normals(); keep(inner, lambda c: c.z > .855); out.append(inner)
    # sleeves, each closed inside the cuff
    S, ru, rv, r_at = C['sleeve']
    for k in (0, 1):
        o, G = cloth(S, ru, rv, wool, k*ru*rv, True); out.append(slim(o, .70, 180)); c = sum(G[-1], Vector())/ru; c1 = sum(G[-2], Vector())/ru; d = c1-c; well = loft([[c+(p-c)*1.0 for p in G[-1]], [c+(p-c)*.93-d*.06 for p in G[-1]], [c+(p-c)*.84+d*.05 for p in G[-1]], [c1+(p-c)*.70+d*.5 for p in G[-1]]], lining, caps=(0, 1), sharp=100); well.data.flip_normals() if well.data.polygons[-1].normal.dot(d) > 0 else None; K.set_mat(well, wool, range(ru)); out.append(well)          # one looks into it
    keep(back, lambda c: abs(c.x-.02) < .12 or c.z > .80); nape = K.copy(back); nape.data.flip_normals(); keep(nape, lambda c: c.z > .77); K.xform(nape, (0, .003, -.003)); K.set_mat(nape, wool); out += [back, nape]+[p[0] for p in panels]
    for o, G in panels:                                         # what shows of the inside over the top of the seat back
        q = keep(K.copy(o), lambda c: c.z > .815); N = [v.normal.copy() for v in q.data.vertices]; K.set_mat(q, lining)
        for v, n in zip(q.data.vertices, N): v.co -= n*.0025
        q.data.flip_normals(); out.append(q)
    return K.join(out)

def _curve(points, n, bends=0):
    """Smooth curve through the points, resampled to n steps: equal ones, or shorter where it turns if bends > 0 (metres of
    length that one radian of turning counts for)."""
    P = [Vector(p) for p in points]; Q = []
    for i in range(len(P)-1):
        a, b, c, d = P[max(i-1, 0)], P[i], P[i+1], P[min(i+2, len(P)-1)]
        for k in range(8): t = k/8; Q.append(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    Q.append(P[-1]); L = _run([[q] for q in Q]); out = []
    if bends:
        turn = [0.0]+[(Q[i]-Q[i-1]).angle(Q[i+1]-Q[i], 0) for i in range(1, len(Q)-1)]+[0.0]; t = 0; M = [0.0]
        for i in range(1, len(Q)): t += (turn[i-1]+turn[i])/2*bends; M.append(L[i]+t)
        L = M
    for k in range(n+1): s = L[-1]*k/n; i = next(i for i in range(1, len(L)) if L[i] >= s-1e-9); out.append(Q[i-1].lerp(Q[i], (s-L[i-1])/(L[i]-L[i-1])))
    return out

@prop('scarf_drop', lod=.5, ao=.15, solid=False)
def scarf_drop():
    """Red wool scarf lying where it slid off somebody's shoulders, .72 x .45 m. Folded lengthways into two flat layers: the
    edge of the upper one wanders along it, and that line is what makes it cloth and not a hose."""
    C = _curve([(-.335, .120, 0), (-.215, .175, 0), (-.075, .150, 0), (.040, .045, 0), (.030, -.095, 0), (-.085, -.150, 0), (-.165, -.060, 0), (-.095, .075, 0), (.045, .165, 0), (.180, .150, 0), (.270, .045, 0), (.262, -.095, 0), (.330, -.190, 0)], 35, .13); n = len(C); rings = []; nz = lambda t, k: noise.noise(Vector((t*13, k*3.1, 2.7)))
    for i, c in enumerate(C):
        t = i/(n-1); d = (C[min(i+1, n-1)]-C[max(i-1, 0)]).normalized(); s = Vector((-d.y, d.x, 0)); end = 1-smooth(t/.10)+smooth((t-.90)/.10); w = .138+.050*nz(t, 1)+.030*end; h = lerp(.0215+.012*nz(t*1.6, 2), .0085, end)
        over = .021*smooth((t-.535)/.07)*(1-smooth((t-.69)/.08)); f = lerp(.10+.42*nz(t*.8, 6), .30, end); e0, e1 = .07*nz(t*1.7, 8)*(1-end), .07*nz(t*1.5, 9)*(1-end); q = []          # over: where it crosses itself; f: the edge of the upper layer
        for x, z in ((-.500+e0, 0), (-.500+e0, .46), (-.40, .84+.35*nz(t*2, 3)), (lerp(-.41, f, .55), .64+.60*nz(t*2.3, 4)), (f, .94+.30*nz(t*2, 5)), (f-.012, .36), (lerp(f, .47, .70), .44+.50*nz(t*2.4, 7)), (.495+e1, .28), (.500+e1, 0)): q.append(c+s*(x*w)+Vector((0, 0, .0008+(over+h*max(.12, z) if z else 0))))
        rings.append(q)
    out = [patch(range(9), range(n), lambda u, v: rings[int(v)][int(u)], 'fabric_red', sharp=66)]; out[0].data.flip_normals() if sum(f.normal.z for f in out[0].data.polygons) < 0 else None; rng = random.Random(3)
    for e, c in ((0, C[0]), (-1, C[-1])):                        # knotted fringe
        d = (C[e]-C[1 if e == 0 else -2]).normalized(); s = Vector((-d.y, d.x, 0)); w = .155
        for k in range(9): a = c+s*w*((k+.5)/9-.5)+Vector((0, 0, .0062)); b = a+(d+s*rng.uniform(-.35, .35)).normalized()*rng.uniform(.035, .050)-Vector((0, 0, .0050)); p = s*.0045; out.append(K.from_data([a-p, a+p, b+p*.7, b-p*.7], [[0, 1, 2, 3], [3, 2, 1, 0]], 'fabric_red', None, 'fringe', smooth=False))
    return K.join(out)

# ================================================================== left on a seat
# The sling pads slope back by nine degrees and props are only ever turned about the vertical, so papers that lie on a
# seat exist a second time, already tilted, in the coordinates of a seat4 seat centred on x = 0 (like coat_on_seat).
def _on_seat(o, x, y, yaw, sink=.008):
    t = (y+.312)/.394; K.xform(o, rot=(0, 0, yaw)); return K.xform(o, (x, y, lerp(.4356, .3745, t)-sink), (-8.8, 0, 0))

@prop('newspaper_on_seat', lod=1, ao=.2, solid=False)
def newspaper_on_seat(): return _on_seat(newspaper(), .015, -.105, 7)

@prop('magazine_on_seat', lod=1, ao=.2, solid=False)
def magazine_on_seat(): return _on_seat(magazine(), -.045, -.125, -14)

@prop('phone_on_seat', lod=1, ao=.2, solid=False)
def phone_on_seat(): return _on_seat(phone_flat(), .075, -.055, 31, .013)

# ================================================================== plants
def _leaves(polys, mat='leaf'):
    """Blades given as lists of point rows [(left, right) | tip], built with a front and a back so they never vanish edge-on."""
    V, F, U = [], [], []
    for rows in polys:
        k = len(V); n = len(rows)-1; s = _run([[r[0]] for r in rows]); w = max((Vector(r[1])-Vector(r[0])).length for r in rows if len(r) > 1)
        for r in rows[:-1]: V += [r[0], r[1]]
        V.append(rows[-1][0])
        for i in range(n-1): F.append([k+2*i, k+2*i+1, k+2*i+3, k+2*i+2]); U.append([(0, s[i]), (w, s[i]), (w, s[i+1]), (0, s[i+1])])
        F.append([k+2*(n-1), k+2*(n-1)+1, k+2*n]); U.append([(0, s[n-1]), (w, s[n-1]), (w/2, s[n])])
    a = K.from_data(V, F, mat, U, 'leaves', sharp=180); b = K.copy(a); b.data.flip_normals(); return K.join([a, b])

def _frond(base, az, lift, length, droop, rng, pairs=11, wide=.039, dry=0.0):
    """Feather palm leaf: bare stalk, then pairs of leaflets that lengthen, hang, and shorten towards the tip."""
    a = Vector((math.cos(az), math.sin(az), 0)); up = Vector((0, 0, 1)); p = Vector(base); P = [p.copy()]; T = []; e = lift; n = 9
    for i in range(n): d = a*math.cos(e)+up*math.sin(e); T.append(d); p = p+d*length/n; P.append(p.copy()); e -= droop*(.35+1.3*i/n)/n
    T.append(T[-1]); side = Vector((-a.y, a.x, 0)); green, brown = [], []
    for k in range(pairs*2):                                    # leaflets alternate rather than pair exactly
        t = .30+.69*(k+.4*rng.random())/(pairs*2-1); s = -1 if k % 2 else 1; f = min(t*n, n-1e-6); i = int(f); q = P[i].lerp(P[i+1], f-i); d = T[i].lerp(T[i+1], f-i).normalized(); nrm = side.cross(d).normalized(); u = (t-.30)/.69
        L = length*(.12+.36*math.sin(math.pi*min(1, u*.92+.10))**.8)*rng.uniform(.9, 1.08); out = (side*s*math.cos(.55+.55*u)+d*math.sin(.55+.55*u)+nrm*rng.uniform(.02, .26)).normalized(); w = wide*rng.uniform(.8, 1.05)*(1-.45*u); tilt = (d*.9+nrm*s*rng.uniform(-.5, .2)).normalized(); rows = []; g = q.copy()
        for j, c in enumerate((.45, 1.0, .72)): rows.append((tuple(g-tilt*w*c/2), tuple(g+tilt*w*c/2))); g = g+out*L/3; out = (out-up*(.24+.16*rng.random())).normalized()
        rows.append((tuple(g),)); (brown if rng.random() < dry*(.3+u) else green).append(rows)
    objs = [K.tube(P, .0052, 'leaf', 3, caps=False)]
    if green: objs.append(_leaves(green))
    if brown: objs.append(_leaves(brown, 'cardboard'))
    return objs

def _soil(r, z, seed, mat='soil', n=14):
    """Mulch surface, never level."""
    rng = random.Random(seed); R = [[(r*q*math.cos(2*math.pi*i/n), r*q*math.sin(2*math.pi*i/n), z+rng.uniform(-.008, .012)*(q < 1)) for i in range(n)] for q in (1, .66, .33)]; o = loft(R, mat, caps=(0, 1), sharp=80); return o

@prop('planter_palm', lod=.42, ao=.6)
def planter_palm():
    """Kentia palm in a round steel planter, 2.2 m tall and up to 2.1 m across. Nobody waters it; one frond has dried out."""
    rng = random.Random(12); r, h = .26, .46
    out = [K.lathe([(0, .02), (r-.035, .02), (r-.035, .0), (r-.030, .0), (r-.030, .035), (r-.006, .035), (r, .041), (r, h-.006), (r-.004, h), (r-.026, h), (r-.030, h-.005), (r-.030, h-.05)], 'steel', 30, sharp=40), _soil(r-.028, h-.045, 3)]
    stems = [((.03, -.02), (.08, -.07), .86, 4), ((-.05, .04), (-.07, .06), 1.12, 4), ((.05, .07), (.05, .11), .58, 2)]; k = 0
    for (x, y), (dx, dy), H, n in stems:
        B = Vector((x, y, h-.06)); C = B+Vector((dx, dy, H)); P = [B.lerp(C, t)+Vector((dx, dy, 0))*.25*math.sin(math.pi*t) for t in _steps(6)]; out.append(K.tube(P[:5], .0175, 'fabric_tan', 7, caps=False)); out.append(K.tube(P[4:], .0165, 'leaf', 7, caps=False)); out += [K.lathe([(.0180, -.003), (.0200, 0), (.0180, .003)], 'soil', 7, tuple(q)) for q in P[1:5]]
        for i in range(n):
            az = 2.399*k+rng.uniform(-.25, .25); old = i == 0 and n == 4; k += 1
            out += _frond(C-(C-B).normalized()*.02*i, az, rng.uniform(1.18, 1.44) if not old else .82, rng.uniform(.90, 1.10)*(1 if n == 4 else .84), rng.uniform(1.25, 1.65) if not old else 2.1, rng, dry=.55 if old and dx > 0 else .03)
    return K.join(out)

@prop('planter_snake', lod=.5, ao=.35)
def planter_snake():
    """Trough of snake plants, 1.05 x .34 m, leaves up to .95 m."""
    rng = random.Random(21); w, d, h = 1.05, .34, .40; blades = []
    out = [puck((w, d, .022, 2), [(.012, .035), (0, .035), (0, h-.004), (.004, h), (.022, h), (.024, h-.004), (.024, h-.05)], 'laminate_dark', caps=(1, 0), sharp=45), K.box((w-.08, d-.08, .04), (0, 0, .02), 'void_black'), puck((w-.044, d-.044, .012, 1), [(0, 0), (0, .001)], 'soil', caps=(0, 1), loc=(0, 0, h-.045))]
    for i in range(18): x, y = rng.uniform(-.47, .47), rng.uniform(-.125, .125); out.append(K.box((rng.uniform(.02, .045), rng.uniform(.012, .022), .006), (x, y, h-.041), 'wood_walnut', rot=(rng.uniform(-14, 14), rng.uniform(-14, 14), rng.uniform(0, 180))))          # bark chips
    for c in range(9):                                          # clumps of blades that lean away from their centre, the inner ones taller
        cx, cy = -.42+c*.105+rng.uniform(-.02, .02), (-.055 if c % 2 else .055)+rng.uniform(-.02, .02); m = rng.choice((5, 6, 6, 7))
        for j in range(m):
            az = 2*math.pi*j/m+rng.uniform(-.5, .5); a = Vector((math.cos(az), math.sin(az), 0)); s = Vector((-a.y, a.x, 0)); inner = j % 3 == 0; H = rng.uniform(.46, .62) if inner else rng.uniform(.26, .50); W = rng.uniform(.042, .060); lean = rng.uniform(.02, .10) if inner else rng.uniform(.08, .26); tw = rng.uniform(-1.3, 1.3); p0 = Vector((cx, cy, h-.05))+a*(.010 if inner else .024); L, R = [], []; wav = rng.uniform(0, 6)
            for t, q in ((0, .60), (.20, .90), (.42, 1.0), (.64, .90), (.85, .55), (1, 0)):
                p = p0+a*(lean*t*t*H*1.6+.012*t)+s*(.007*math.sin(t*7+wav))+Vector((0, 0, H*t)); g = s*math.cos(tw*t)+a*math.sin(tw*t); f = a*math.cos(tw*t)-s*math.sin(tw*t); mid = p-f*.0085*(1-t)            # shallow gutter down the middle
                L.append((tuple(p-g*W*q/2), tuple(mid)) if q else (tuple(p),)); R.append((tuple(mid), tuple(p+g*W*q/2)) if q else (tuple(p),))
            blades += [L, R]
    out.append(_leaves(blades)); return K.join(out)

# ================================================================== ceiling fixtures (origin on the ceiling plane, hanging down)
CLOCK_Y, CLOCK_Z = .059, -.80                                   # clock_double: origins of the hands sit at y = -/+CLOCK_Y, this far below the ceiling

@prop('clock_double', lod=.4, ao=.3, ground=False, solid=False)
def clock_double():
    """Double-sided station clock, .64 m across, without hands. Lit dials with baton markers."""
    R, d, f = .32, .054, .082; case = K.lathe([(R-.040, -f), (R-.012, -f), (R-.003, -f+.006), (R, -f+.016), (R, f-.016), (R-.003, f-.006), (R-.012, f), (R-.040, f)], 'paint_dark', 40, sharp=45); out = [case]
    for s in (-1, 1):                                           # polished inner bezel sloping to the dial
        b = K.lathe([(R-.040, f), (R-.043, f-.0005), (R-.050, d)], 'chrome', 40); b = K.xform(b, rot=(0, 0, 0) if s > 0 else (180, 0, 0)); out.append(b)
    drum = K.xform(K.join(out), (0, 0, CLOCK_Z), (90, 0, 0)); out = [drum]; r = R-.050; C = circle(r, 40)
    for s in (0, 180):
        dial = sticker('dial', C, glow=True); marks = []
        for i in range(60):
            a = math.radians(6*i); big = i % 5 == 0; r0, r1, w = (.186, .252, .0105 if i % 15 else .0125) if big else (.230, .252, .0036); u, v = Vector((math.sin(a), 0, math.cos(a))), Vector((math.cos(a), 0, -math.sin(a)))*w; Q = [u*r0-v, u*r0+v, u*r1+v, u*r1-v]
            marks.append((Q, [0, 1, 2, 3]))
        V = [tuple(p+Vector((0, -.0008, 0))) for Q, _ in marks for p in Q]; m = K.from_data(V, [[4*k+i for i in range(4)] for k in range(60)], 'void_black', None, smooth=False)
        face = K.join([dial, m, K.cyl(.0065, .010, (0, 0, 0), 'paint_dark', 8, rot=(90, 0, 0))]); out.append(K.xform(K.xform(face, (0, -d, 0)), (0, 0, CLOCK_Z), (0, 0, s)))
    out += [K.tube([(0, 0, -.012), (0, 0, CLOCK_Z+R-.004)], .0165, 'paint_dark', 12, caps=False), K.lathe([(.0165, -.034), (.024, -.032), (.060, -.014), (.066, -.008), (.066, 0)], 'paint_dark', 20), K.lathe([(.0165, CLOCK_Z+R+.030), (.022, CLOCK_Z+R+.028), (.030, CLOCK_Z+R-.006)], 'paint_dark', 14)]
    return K.join(out)

def _hand(length, tail, w0, w1, y, hub, mat='void_black'):
    o = K.extrude([(-w0/2, -tail), (w0/2, -tail), (w1/2, length), (-w1/2, length)], .0022, mat, bev=.0006); K.xform(o, rot=(90, 0, 0)); K.xform(o, (0, y, 0)); return K.join([o, K.xform(K.lathe([(hub, 0), (hub, .004), (hub*.8, .0052), (0, .0052)], mat, 14), (0, y, 0), (90, 0, 0))])

@prop('clock_hour', lod=1, ao=.1, ground=False, solid=False)
def clock_hour():
    """Hour hand pointing to twelve (+Z), pivot at the origin, lying in y = -.006..0."""
    return _hand(.168, .044, .026, .019, 0, .017)

@prop('clock_minute', lod=1, ao=.1, ground=False, solid=False)
def clock_minute():
    """Minute hand pointing to twelve (+Z), pivot at the origin, riding just in front of the hour hand."""
    return _hand(.243, .058, .019, .0125, -.0055, .013)

@prop('camera_dome', lod=.4, ao=.12, ground=False, solid=False)
def camera_dome():
    """Smoked dome camera on a white surface mount."""
    base = K.lathe([(.074, 0), (.0765, -.004), (.0765, -.026), (.073, -.034), (.060, -.038), (.0555, -.0375)][::-1], 'plastic_white', 20, sharp=40)
    dome = K.lathe([(0, -.0905), (.019, -.0875), (.0365, -.0785), (.049, -.0640), (.0550, -.0470), (.0555, -.0370)], 'screen_black', 20, sharp=80); led = K.box((.0022, .003, .0018), (.040, -.0535, -.0365), 'em_red')
    return K.join([base, dome, led, K.cyl(.0022, .002, (-.058, .030, -.0395), 'steel_dark', 6)])

@prop('speaker_ceiling', lod=.5, ao=.1, ground=False, solid=False)
def speaker_ceiling():
    """Round 210 mm ceiling loudspeaker."""
    rim = K.lathe([(.086, -.0065), (.092, -.0088), (.101, -.0072), (.1055, -.0030), (.1060, 0)], 'plastic_white', 20, sharp=60); grille = K.lathe([(0, -.0110), (.086, -.0065)], 'perforated', 20, sharp=80); return K.join([rim, grille])

@prop('sprinkler', lod=1, ao=.06, ground=False, solid=False)
def sprinkler():
    """Pendent sprinkler: chrome rose, frame arms, red bulb, toothed deflector."""
    rose = K.lathe([(.0082, -.0108), (.016, -.0085), (.0355, 0)], 'chrome', 12, sharp=60); body = K.lathe([(0, -.0220), (.0085, -.0220), (.0085, -.0105)], 'chrome', 6)
    arms = [K.tube([(s*.0070, 0, -.0215), (s*.0125, 0, -.0330), (s*.0020, 0, -.0490)], .0019, 'chrome', 4, caps=False) for s in (-1, 1)]; bulb = K.tube([(0, 0, -.0220), (0, 0, -.0460)], .0021, 'glass_rose', 5, caps=False)
    T = [((.0155 if i % 2 else .0118)*math.cos(math.pi*i/8), (.0155 if i % 2 else .0118)*math.sin(math.pi*i/8)) for i in range(16)]; defl = K.extrude(T, .0010, 'chrome', (0, 0, -.0510)); return K.join([rose, body, *arms, bulb, defl])

@prop('smoke_detector', lod=1, ao=.08, ground=False, solid=False)
def smoke_detector():
    """Optical smoke detector, 104 mm, status light on."""
    b = K.lathe([(0, -.0480), (.027, -.0462), (.034, -.0400)], 'plastic_white', 12, sharp=35); v = K.lathe([(.032, -.0400), (.032, -.0290)], 'void_black', 12); c = K.lathe([(.0315, -.0289), (.0460, -.0245), (.0520, -.0120), (.0520, 0)], 'plastic_white', 12, sharp=50)
    f = [K.box((.0015, .0060, .0110), (.0335*math.cos(a), .0335*math.sin(a), -.0345), 'plastic_white', rot=(0, 0, math.degrees(a)-90)) for a in [math.pi*(k+.5)/2 for k in range(4)]]; return K.join([b, v, c, *f, K.box((.0030, .0030, .0016), (.020, -.026, -.0452), 'em_red')])

@prop('exit_box', lod=1, ao=.1, ground=False, solid=False)
def exit_box():
    """Illuminated exit sign hung on two rods, box .42 x .185 m centred .33 m below the ceiling. Its two arrows disagree."""
    z = -.33; body = K.box((.424, .052, .190), (0, 0, z), 'alu', .005); out = [body]
    for s in (0, 180): out.append(K.xform(label('exit', .404, .1772, (0, -.0264, 0), glow=True), (0, 0, z), (0, 0, s)))
    return K.join(out+[K.tube([(x, 0, z+.094), (x, 0, -.010)], .0040, 'alu', 5, caps=False) for x in (-.15, .15)]+[K.box((.34, .040, .012), (0, 0, -.006), 'alu', .003)])

@prop('vent_diffuser', lod=.6, ao=.12, ground=False, solid=False)
def vent_diffuser():
    """600 mm four-way ceiling diffuser. Everything hangs below the ceiling plane, because the ceilings are not cut open."""
    sq = lambda a, z: [(a, a, z), (-a, a, z), (-a, -a, z), (a, -a, z)]; out = [K.floor_quad(-.272, -.272, .272, .272, -.0015, 'void_black', down=True)]
    out.append(outward(K.shade(loft([sq(.297, 0), sq(.2965, -.0155), sq(.2915, -.0195), sq(.280, -.0200), sq(.262, -.0040)], 'paint_white', caps=(0, 0), sharp=20), 20)))
    if out[1].data.polygons[8].normal.z > 0: out[1].data.flip_normals()
    for a in (.240, .190, .140, .090):                          # each louvre is a sloping skirt with a rolled lip, seen from below and from the side
        q = K.lathe([((a-.040)*2**.5, -.0040), (a*2**.5, -.0230), ((a+.0035)*2**.5, -.0225), ((a-.034)*2**.5, -.0030)], 'paint_white', 4, rot=(0, 0, 45), sharp=20); out.append(K.uv_box(q))
    return K.join(out+[K.box((.096, .096, .012), (0, 0, -.0165), 'paint_white', .003)]+[K.box((.0035, .70, .014), (0, 0, -.0100), 'paint_white', rot=(0, 0, a)) for a in (45, -45)])

# ================================================================== floor fixtures
@prop('fire_ext', lod=.4, ao=.3)
def fire_ext():
    """Foam extinguisher on a floor stand with its sign, 1.38 m tall. Origin at the back edge, so y = 0 can touch a wall."""
    r = .078; y = -.03; z = .055
    body = K.lathe([(r, z+.030), (r, z+.405), (r*.93, z+.440), (r*.70, z+.468), (.026, z+.487), (.021, z+.502)], 'paint_red', 18, (0, y, 0), sharp=60); out = [body]
    out += [K.lathe([(r-.004, z), (r+.0030, z+.004), (r+.0030, z+.030), (r+.0002, z+.034)], 'plastic_black', 18, (0, y, 0)), wrap(art('extlabel'), r+.0007, z+.165, z+.348, -56, 56, 8, loc=(0, y, 0))]
    out += [K.cyl(.0165, .046, (0, y, z+.500), 'chrome', 10), K.xform(K.cyl(.0135, .010, (0, 0, 0), 'chrome', 10, caps=False), (0, y-.016, z+.520), (90, 0, 0)), K.xform(sticker('gauge', circle(.0130, 10)), (0, y-.0264, z+.520))]                 # valve and gauge
    grip = [(-.004, .543), (.052, .556), (.102, .541), (.104, .549), (.056, .568), (-.006, .557)]; lever = [(-.004, .566), (.050, .592), (.106, .590), (.107, .597), (.048, .603), (-.006, .580)]
    for P, w in ((grip, .020), (lever, .016)): o = profile_yz([(a, z+b-.012) for a, b in P], w, 'plastic_black' if P is lever else 'steel', 0, .0015); out.append(K.xform(o, (0, y, 0), (0, 0, 128)))
    out.append(K.tube([(.010*math.cos(a)-.012, y-.022, z+.556+.010*math.sin(a)) for a in [math.pi/3*k for k in range(6)]], .0016, 'steel', 3, closed=True)); out.append(K.box((.010, .002, .018), (-.012, y-.024, z+.536), 'plastic_yellow'))
    out.append(K.tube([(-.012, y, z+.518), (-.062, y-.010, z+.512), (-.106, y-.016, z+.430), (-.098, y-.018, z+.240), (-.090, y-.020, z+.150)], .0082, 'rubber_black', 6, corner=.075, cseg=3)); out.append(K.lathe([(.0105, 0), (.0110, .040), (.0085, .060)], 'plastic_black', 8, (-.0885, y-.0205, z+.095), (0, -3, 0)))
    out += [puck((.32, .30, .05, 3), [(0, 0), (.004, .012)], 'paint_dark', caps=(0, 1), loc=(0, .015, 0)), K.cyl(.014, 1.20, (0, .100, .010), 'steel', 8, caps=False), K.box((.13, .11, .012), (0, y, .050), 'steel', .003), K.tube([(0, .100, .040), (0, y, .040)], .010, 'steel', 6)]
    out.append(girdle(r*2+.004, r*2+.004, r+.002, .014, .003, 'steel', 3, plane='xy', at=z+.375, centre=(0, y))); out += [K.box((.022, .034, .014), (0, .072, z+.375), 'steel'), plate(K.rrect(.212, .212, .012, 2), .004, 'paint_white', (0, .086, 1.270), (90, 0, 0), .001), label('extsign', .200, .200, (0, .0817, 1.270)), K.cyl(.0155, .010, (0, .100, 1.205), 'plastic_black', 10)]
    return K.xform(K.join(out), (0, -.166, 0))

def _handset(seg=8):
    """Payphone receiver along Z, earpiece up, hollow side towards -Y; cord enters at the bottom (z = -.115)."""
    S = [(-.112, .010, .018, .010), (-.106, .002, .026, .019), (-.086, -.001, .028, .021), (-.052, .014, .0180, .0145), (.052, .014, .0180, .0145), (.086, -.001, .028, .021), (.106, .002, .026, .019), (.112, .010, .018, .010)]
    h = loft([[(a*math.copysign(abs(math.cos(t))**.75, math.cos(t)), y+b*math.copysign(abs(math.sin(t))**.75, math.sin(t)), z) for t in [2*math.pi*i/seg for i in range(seg)]] for z, y, a, b in S], 'plastic_black', sharp=65); caps = [K.xform(K.cyl(.0215, .003, (0, 0, 0), 'plastic_black', 10), (0, -.0185, z), (90, 0, 0)) for z in (-.090, .090)]
    return K.join([h, *caps, K.cyl(.0062, .012, (0, .008, -.122), 'steel', 6, caps=False)])

@prop('payphone_bank', lod=.36, ao=.45)
def payphone_bank():
    """Three hooded telephones, 2.20 x .49 x 2.06 m; origin at the back plane, so it can stand against a wall or free (the back is
    finished). The middle receiver hangs off its cord."""
    out = [K.box((.055, .055, 2.03), (x, .225, 1.015), 'alu', .005) for x in (-1.022, -.341, .341, 1.022)]+[plate(K.rrect(.16, .30, .02, 2), .010, 'steel', (x, .10, 0), bev=0) for x in (-1.022, 1.022)]+[plate(K.rrect(.10, .30, .02, 2), .010, 'steel', (x, .10, 0), bev=0) for x in (-.341, .341)]
    out += [K.box((2.10, .030, 1.23), (0, .232, 1.385), 'laminate_grey', .003), K.box((2.10, .060, .030), (0, .225, 2.045), 'alu', .004), K.box((2.04, .024, .05), (0, .225, .30), 'alu', .003)]
    fin = [(.217, .985), (.217, 1.985)]+[tuple(p[:2]) for p in [(q.x, q.y) for q in K.fillet([Vector((.217, 1.985, 0)), Vector((-.165, 1.985, 0)), Vector((-.235, 1.76, 0)), Vector((-.200, 1.15, 0)), Vector((-.02, .985, 0)), Vector((.217, .985, 0))], .09, 2)][1:-1]]
    for b, cx in enumerate((-.681, 0, .681)):
        for s in (-1, 1):
            out.append(profile_yz(fin, .016, 'paint_blue', cx+s*.300, .0035)); w = [(y*.92+.012, lerp(1.485, z, .93)) for y, z in fin]; o = K.from_data([(cx+s*.2905, y, z) for y, z in w], [list(range(len(w)))[::-1 if s > 0 else 1]], 'perforated', None, smooth=False); out.append(o)      # acoustic lining
        P = [(.217, 1.975), (-.150, 1.975), (-.185, 1.955), (-.222, 1.825)]; out.append(patch([-1, 1], range(4), lambda u, v: (cx+u*.293, *P[int(v)]), 'paint_blue', flip=True, sharp=50)); out.append(patch([-1, 1], range(3), lambda u, v: (cx+u*.293, P[int(v)][0]+.012*(v > 1), P[int(v)][1]-.014), 'paint_white', sharp=50))
        hd = K.join([K.box((.520, .030, .112), (0, 0, 0), 'alu_dark', .004), label('payhead', .500, .100, (0, -.0156, 0), glow=True)]); out.append(K.xform(hd, (cx, -.200, 1.888), (-15, 0, 0)))
        out.append(K.xform(K.quad(.42, .05, mat='em_white'), (cx, .02, 1.957), (90, 0, 0)) if b != 2 else K.xform(K.quad(.42, .05, mat='laminate_white'), (cx, .02, 1.957), (90, 0, 0)))              # the third hood light has failed
        out.append(plate(K.rrect(.55, .300, .035, 3), .014, 'steel', (cx, .055, .975), bev=.003)); out.append(K.box((.10, .012, .09), (cx, .190, .935), 'steel'))
        # telephone
        cz, y = 1.335, .085; body = [K.box((.200, .130, .500), (0, .150, 0), 'paint_dark', .010, 2), K.box((.178, .008, .474), (0, y+.001, 0), 'steel', .003)]; F = y-.0032; kx, kz = .030, -.045
        for i in range(12):
            c, r = i % 3, i//3; k = K.box((.0165, .007, .0150), (kx+(c-1)*.0205, F-.0030, kz+(1.5-r)*.0196), 'steel'); keep(k, lambda q: q.y < F-.0001 and q.y > F-.0062); a = K.quad(.0165, .0150, (kx+(c-1)*.0205, F-.0066, kz+(1.5-r)*.0196), uv=art('keypad', c/3+.022, r/4+.018, (c+1)/3-.022, (r+1)/4-.018)); body += [k, a]
        body += [K.box((.070, .003, .088), (kx, F, kz), 'paint_dark'), K.box((.092, .007, .034), (kx-.004, F-.002, .066), 'plastic_black', .002), label('lcd', .078, .0231, (kx-.004, F-.0058, .066), glow=True)]
        body += [K.box((.030, .010, .040), (.058, F-.003, .165), 'chrome', .003), K.box((.0035, .002, .026), (.058, F-.0082, .167), 'void_black'), K.box((.058, .008, .014), (.034, F-.003, .115), 'plastic_yellow'), K.box((.050, .002, .0025), (.034, F-.0072, .115), 'void_black'), K.cyl(.0085, .005, (-.010, F, .190), 'chrome', 9, rot=(90, 0, 0)), K.box((.0012, .001, .008), (-.010, F-.0055, .190), 'void_black')]
        body += [K.box((.062, .010, .052), (.042, F-.003, -.170), 'chrome', .004), K.box((.050, .002, .038), (.042, F-.0082, -.168), 'steel_dark'), K.box((.05, .004, .006), (.042, F-.011, -.186), 'chrome'), label('asset', .034, .0133, (-.052, F-.0008, -.205))]
        body += [K.box((.044, .030, .036), (-.056, F-.012, .092), 'plastic_black', .006), K.box((.044, .030, .036), (-.056, F-.012, -.088), 'plastic_black', .006)]
        cord = lambda P: K.tube(P, .0046, 'steel', 5, corner=.045, cseg=2)
        hx = -.056; hy = F-.046
        if b != 1: body += [K.xform(_handset(), (hx, hy+.004, .003), (0, 0, 180)), cord([(-.075, F, -.225), (-.078, F-.035, -.262), (-.070, F-.070, -.345), (-.022, F-.095, -.345), (-.030, F-.085, -.215), (hx, hy-.004, -.118)])]
        else: body += [K.box((.006, .012, .026), (hx, F-.030, .098), 'chrome', .002), cord([(-.075, F, -.225), (-.078, F-.040, -.262), (-.085, F-.165, -.300), (-.080, F-.232, -.350), (-.078, F-.240, -.640)]), K.xform(_handset(), (-.078, F-.240, -.755), (180, 4, 38))]
        out.append(K.xform(K.join(body), (cx, 0, cz))); card = [plate(K.rrect(.142, .186, .006, 1), .004, 'alu', (0, .0145, 0), (90, 0, 0), .001), label('paycard', .132, .1747, (0, .0100, 0))]; out.append(K.xform(K.join(card), (cx+.198, .200, 1.440)))
    # a notice taped over the left phone's keypad, and directories in their binders
    q = patch(2, 3, lambda u, v: ((u-.5)*.150, -.004-.012*(1-v)**2-.003*math.sin(u*3), (v-.5)*.103), 'decal', art('oos'), sharp=80); out.append(K.xform(q, (-.681+.030, .076, 1.300), (0, -3, 0)))
    for x, t in ((-.655, .046), (.690, .034)):
        out += [K.box((t, .196, .262), (x, .070, .812), 'paper'), K.tube([(x, -.040, .952), (x, .185, .952)], .006, 'steel', 6)]
        out += [K.box((.0035, .212, .282), (x+s*(t/2+.003), .068, .814), 'plastic_blue') for s in (-1, 1)]+[K.box((t+.012, .212, .010), (x, .068, .951), 'plastic_blue', .003)]+[K.box((.008, .010, .030), (x, y, .960), 'steel') for y in (-.030, .175)]
    return K.xform(K.join(out), (0, -.255, 0))

@prop('charging_post', lod=.4, ao=.4)
def charging_post():
    """Steel power column, 1.16 m, with a socket pair on every side, a lit cap and one forgotten cable."""
    w = .165; out = [puck((.30, .30, .02, 2), [(0, 0), (0, .006), (.003, .009)], 'steel', caps=(0, 1)), puck((w, w, .022, 3), [(0, .009), (0, 1.045)], 'steel', caps=(0, 0)), puck((w, w, .022, 3), [(0, 1.045), (.005, 1.0485), (0, 1.052)], 'void_black', caps=(0, 0)), puck((w, w, .022, 3), [(0, 1.052), (0, 1.148), (.004, 1.154), (.010, 1.156)], 'screen_black', caps=(0, 1))]
    out[2].data.flip_normals()                                  # the shadow gap under the cap is a groove: it faces outwards on its inside
    for a in (0, 90, 180, 270):
        f = [label('charge', .066, .0858, (0, -w/2-.0008, 1.100), glow=True)]
        for z in (.640, .800): f += [K.box((.094, .006, .094), (0, -w/2-.002, z), 'plastic_white', .002), label('socket', .086, .086, (0, -w/2-.0054, z))]
        f += [K.box((.110, .002, .270), (0, -w/2-.0004, .720), 'laminate_dark'), K.box((.004, .002, .004), (.036, -w/2-.002, .862), 'em_green')]; out.append(K.xform(K.join(f), rot=(0, 0, a)))
    out += [K.cyl(.008, .004, (sx*.118, sy*.118, .009), 'chrome', 6) for sx in (-1, 1) for sy in (-1, 1)]; plug = K.box((.030, .024, .030), (.008, -w/2-.017, .632), 'plastic_white', .004); out.append(plug)
    out.append(K.tube([(.008, -w/2-.029, .630), (.012, -w/2-.055, .600), (.030, -w/2-.070, .300), (.060, -w/2-.085, .0045), (.130, -w/2-.130, .0035), (.205, -w/2-.090, .0035), (.230, -w/2-.010, .0035), (.180, -w/2+.020, .0035)], .0020, 'plastic_white', 5, corner=.05, cseg=3)); out.append(K.box((.012, .026, .006), (.170, -w/2+.026, .0045), 'plastic_white', .001, rot=(0, 0, 62))); return K.join(out)

@prop('fountain', lod=.42, ao=.4)
def fountain():
    """Stainless drinking fountain, .45 x .46 x 1.05 m. Origin at the back edge: y = 0 touches the wall."""
    w, y1 = .45, .20; out = [K.box((w-.05, .30, .68), (0, .045, .36), 'steel', .008), K.box((w-.09, .27, .05), (0, .055, .025), 'paint_dark')]
    prof = K.fillet([Vector((y1, .70, 0)), Vector((-.10, .70, 0)), Vector((-.232, .835, 0)), Vector((-.250, .935, 0)), Vector((-.240, .955, 0)), Vector((-.215, .955, 0))], .022, 2); shell = [(p.x, p.y) for p in prof]; out.append(patch([-1, 1], range(len(shell)), lambda u, v: (u*w/2, *shell[int(v)]), 'steel', sharp=50))
    cheek = shell+[(y1, .955)]
    for s in (-1, 1): out.append(K.from_data([(s*w/2, y, z) for y, z in cheek], [list(range(len(cheek)))[::-1 if s > 0 else 1]], 'steel', None, smooth=False))
    # dished basin: superellipse bowl pressed into the deck
    n, m = 12, 12; X = [-1, -.93, -.80, -.62, -.40, -.15, .15, .40, .62, .80, .93, 1]; Y = [-1, -.94, -.80, -.58, -.30, 0, .30, .58, .78, .90, 1]
    def bowl(u, v): q = (abs(u/.93)**2.6+abs((v+.06)/.90)**2.6)**(1/2.6); dip = smooth((1.02-q)/.50); return (u*w/2, lerp(-.215, .130, (v+1)/2), .955-.058*dip+.0025*smooth((q-.95)/.08)*(1-smooth((q-1.05)/.08)))
    out.append(patch(X, Y, bowl, 'steel', sharp=60)); out.append(K.box((w, .072, .075), (0, .164, .9925), 'steel', .008)); out.append(K.quad(w, .33, (0, y1+.0005, .865), (0, 0, 180), 'steel_dark'))
    out += [K.lathe([(.024, .8985), (.024, .9010), (.018, .9020), (0, .9005)], 'chrome', 12, (0, -.045, 0)), K.cyl(.0145, .0012, (0, -.045, .9012), 'void_black', 8)]
    out += [K.lathe([(.020, 0), (.022, .003), (.017, .012), (.0125, .020), (.0110, .042)], 'chrome', 12, (.135, .098, .950)), K.tube([(.135, .098, .985), (.135, .094, 1.018), (.112, .060, 1.030), (.100, .044, 1.018)], .0078, 'chrome', 8, corner=.016, cseg=3), K.tube([(.150, .080, .985), (.148, .040, 1.046), (.095, .012, 1.048), (.078, .030, 1.010)], .0038, 'chrome', 6, corner=.022, cseg=2)]
    out += [K.box((.210, .016, .052), (0, -.2455, .892), 'steel_dark', .005, rot=(-6, 0, 0)), K.xform(label('push', .062, .0233), (0, -.2545, .893), (-6, 0, 0))]
    for i in range(7): out.append(K.box((.300, .006, .010), (0, -.1075, .200+i*.026), 'void_black')); out.append(K.box((.304, .009, .006), (0, -.1085, .209+i*.026), 'steel', rot=(-28, 0, 0)))
    out += [label('asset', .060, .0235, (.130, -.1056, .640)), K.cyl(.0065, .003, (-.155, -.1050, .655), 'chrome', 8, rot=(90, 0, 0))]; return K.xform(K.join(out), (0, -.201, 0))

@prop('sign_wet', lod=.6, ao=.25, solid=True)
def sign_wet():
    """Folding caution board, .30 x .60 m, opened unevenly."""
    P = [(-.150, 0), (-.105, 0), (-.090, .022), (.090, .022), (.105, 0), (.150, 0), (.146, .40), (.128, .600), (.112, .622), (-.112, .622), (-.128, .600), (-.146, .40)]; hole = K.rrect(.092, .026, .012, 1); out = []
    for s, a in ((0, 14.5), (180, 12.5)):
        p = K.extrude(P, .009, 'plastic_yellow', holes=[[(x, y+.582) for x, y in hole][::-1]]); K.shade(p, 35); K.bevel(p, .0018, 1, angle=65); K.uv_box(p); K.xform(p, rot=(90, 0, 0)); l = label('wet', .228, .330, (0, -.0093, .305)); q = K.join([p, l]); K.xform(q, (0, 0, -.605)); K.xform(q, (0, -.004, .588), (-a, 0, 0)); out.append(K.xform(q, rot=(0, 0, s)))
    out.append(K.tube([(-.118, 0, .590), (.118, 0, .590)], .0075, 'plastic_black', 7)); out += [strap([(s*.140, -.098, .215), (s*.140, 0, .208), (s*.140, .086, .215)], (s, 0, 0), .010, .002, 'plastic_black') for s in (-1, 1)]; o = K.join(out); K.xform(o, (0, 0, -min(v.co.z for v in o.data.vertices))); return o

# ================================================================== wheeled equipment and the ladder
@prop('wheelchair', lod=.34, ao=.45)
def wheelchair():
    """Airport assistance wheelchair facing -Y, .66 x 1.06 x .94 m; one footplate folded up."""
    out = []; t = .0112; T = lambda P, r=t, c=.06, n=6, m='chrome', cap=False: K.tube(P, r, m, n, corner=c, cseg=3, caps=cap); hx = .225
    for s in (-1, 1):
        x = s*hx; wx = s*.283
        out += [T([(x, .170, .150), (x, .170, .885), (x, .300, .905)], c=.05), T([(x, .170, .165), (x, -.250, .165), (x, -.250, .480), (x, .170, .480)], c=.05), T([(x, .170, .700), (x, -.115, .700), (x, -.140, .480)], c=.05), T([(x, -.250, .400), (x, -.330, .385), (x*.90, -.440, .130)], c=.06), K.cyl(.0165, .125, (x, .300, .905), 'rubber_black', 9, .004, rot=(-90, 0, 0), bseg=1)]
        # drive wheel
        c = lambda r, k, xo=0: [Vector((wx+s*xo, .115+r*math.cos(2*math.pi*i/k), .302+r*math.sin(2*math.pi*i/k))) for i in range(k)]
        out += [K.tube(c(.289, 28), .0130, 'rubber_grey', 5, closed=True), K.tube(c(.272, 28), .0080, 'alu', 3, closed=True), K.tube(c(.245, 24, .036), .0075, 'chrome', 4, closed=True)]
        hub = K.xform(K.lathe([(.010, -.034), (.024, -.032), (.013, -.020), (.013, .020), (.024, .028), (.018, .038), (0, .040)], 'alu', 9), (wx, .115, .302), (0, s*90, 0)); out.append(hub)
        for i in range(18): a = 2*math.pi*i/18; b = a+(.55 if i % 2 else -.55); side = .026 if i % 4 < 2 else -.026; out.append(K.tube([(wx+side, .115+.022*math.cos(a), .302+.022*math.sin(a)), (wx, .115+.270*math.cos(b), .302+.270*math.sin(b))], .0013, 'steel', 3, caps=False))
        out += [K.tube([(wx+s*.010, .115+.262*math.cos(a), .302+.262*math.sin(a)), (wx+s*.036, .115+.245*math.cos(a), .302+.245*math.sin(a))], .0032, 'chrome', 4, caps=False) for a in [2*math.pi*(i+.3)/6 for i in range(6)]]
        # castor, arm pad, skirt guard, brake, footrest
        out.append(castor(.095, .028, .245, (x, -.215, 0), 20 if s > 0 else -35, 12)); out.append(puck((.046, .290, .018, 3), [(.004, 0), (0, .006), (0, .020), (.009, .028)], 'leather_black', caps=(0, 1), sharp=60, loc=(x, .015, .708))); out.append(K.box((.004, .270, .185), (x+s*.004, .020, .592), 'plastic_black'))
        out += [T([(x+s*.022, -.130, .470), (x+s*.030, -.165, .565)], .0055, 0, 6, 'steel'), K.cyl(.0085, .032, (x+s*.030, -.166, .562), 'rubber_black', 7, .003, rot=(18, 0, 0), bseg=1), K.box((.020, .060, .022), (x+s*.022, -.120, .478), 'steel_dark', .003)]
        fp = plate(K.rrect(.150, .170, .020, 2), .012, 'plastic_black', bev=.003); out.append(K.xform(fp, (s*.118, -.470, .105), (4, 0, 0)) if s > 0 else K.xform(fp, (x*.93, -.468, .185), (0, 82, 0))); out.append(K.tube([(x*.90, -.436, .142), (x*.89, -.468, .108), (x*.80, -.500, .106)], .0085, 'steel_dark', 6))
    out += [T([(-hx, .120, .200), (hx, -.040, .462)], .010, 0), T([(hx, .120, .200), (-hx, -.040, .462)], .010, 0), T([(-hx, .170, .300), (hx, .170, .300)], .008, 0)]
    # sling upholstery: seat sags, back bellies out behind
    seat = lambda k, z: (lambda u, v: ((u-.5)*2*(hx+.004), lerp(.150, -.262, v), z-.040*math.sin(math.pi*u)*(.55+.45*math.sin(math.pi*min(1, v*1.2)))+(.010 if v < .98 else -.012)*k+(.0155 if k == 0 and v == 0 else 0))); out += [patch(6, [0, .3, .65, .93, 1], seat(1, .484), 'leather_black', flip=True, sharp=60), patch(6, [0, .5, 1], seat(0, .478), 'leather_black', sharp=60)]
    back = lambda y: (lambda u, v: ((u-.5)*2*(hx+.004), y+.032*math.sin(math.pi*u)*(1-.35*v), lerp(.500, .855, v))); out += [patch(6, 3, back(.157), 'leather_black', sharp=60), patch(6, 3, back(.184), 'leather_black', flip=True, sharp=60)]
    out += [patch(6, 1, lambda u, v: ((u-.5)*2*(hx+.004), lerp(.157, .184, v)+.032*math.sin(math.pi*u)*(1-.35*z0), lerp(.500, .855, z0)), 'leather_black', flip=z0 == 0) for z0 in (0, 1)]
    out.append(patch(6, 1, lambda u, v: ((.5-u)*.300, .1856+.032*math.sin(math.pi*(.5+(.5-u)*.300/(2*hx+.008)))*(1-.35*lerp(.62, .82, v)), lerp(.500, .855, lerp(.62, .82, v))), 'decal', art('assist'), sharp=80))
    pocket = patch(5, 2, lambda u, v: ((.5-u)*.330, .200+.036*math.sin(math.pi*u)*(.6+.4*v)+.006*v, lerp(.515, .690, v)), 'leather_black', sharp=60); out.append(pocket)
    isa = patch(2, 1, lambda u, v: ((.5-u)*.085, .2345+.008*v, lerp(.560, .645, v)), 'decal', art('isa')); out.append(isa); return K.join(out)

@prop('cleaning_cart', lod=.34, ao=.45)
def cleaning_cart():
    """Janitor's cart, long side to the front, 1.28 x .54 x 1.5 m: shelves, bucket and wringer, vinyl waste bag, mop."""
    out = [puck((.98, .47, .05, 3), [(.010, .150), (0, .158), (0, .196), (.006, .206)], 'plastic_grey', caps=(1, 1), sharp=50, loc=(-.03, 0, 0))]
    for sy in (-1, 1): out += [wheel(.100, .036, (.335, sy*.215, .100), 90, 14, 'plastic_grey')]
    out += [castor(.050, .026, .152, (-.440, sy*.170, 0), 60+30*sy, 10) for sy in (-1, 1)]
    # shelf tower
    for sx in (-.085, .335):
        for sy in (-1, 1): out.append(K.box((.034, .034, .770), (sx, sy*.205, .585), 'plastic_grey', .006))
    for z in (.420, .660, .955): out += [plate(K.rrect(.456, .446, .030, 2), .016, 'plastic_grey', (.125, 0, z), bev=.003), K.box((.440, .010, .036), (.125, -.2170, z+.022), 'plastic_grey'), K.box((.440, .010, .036), (.125, .2170, z+.022), 'plastic_grey')]
    out.append(K.box((.012, .400, .700), (.340, 0, .600), 'plastic_grey'))
    # bag in its frame behind the tower
    loop = K.tube([(.345, -.200, .985), (.615, -.200, .985), (.615, .200, .985), (.345, .200, .985)], .011, 'plastic_grey', 8, corner=.05, cseg=3, caps=False); out.append(loop); rng = random.Random(6); n = 18
    def ring(q, z, amp): return [(.482+(.118*q+amp*rng.uniform(-1, 1))*math.copysign(abs(math.cos(a))**.45, math.cos(a)), (.188*q+amp*rng.uniform(-1, 1))*math.copysign(abs(math.sin(a))**.45, math.sin(a)), z+amp*rng.uniform(-1, 1)) for a in [2*math.pi*(i+.5)/n for i in range(n)]]
    out.append(loft([ring(.80, .245, .004), ring(.98, .275, .005), ring(1.05, .45, .009), ring(1.0, .70, .008), ring(1.05, .930, .004), ring(1.10, 1.000, .001), ring(1.02, 1.004, .001), ring(.98, .90, .003)], 'plastic_yellow', caps=(1, 0), sharp=60)); out.append(K.xform(K.extrude([(x*.96, y*.96) for x, y in K.rrect(.246, .386, .05, 3)], .002, 'void_black'), (.482, 0, .905)))
    out.append(K.tube([(.605, -.165, .985), (.680, -.165, 1.010), (.680, .165, 1.010), (.605, .165, .985)], .0125, 'plastic_grey', 8, corner=.04, cseg=3)); out.append(label('asset', .070, .0274, (.125, -.2226, .977)))
    # bucket and wringer on the front deck
    W0 = lambda t, z, i=0: [(x-.315, y, z) for x, y in K.rrect(lerp(.250, .325, t)-2*i, lerp(.310, .390, t)-2*i, .05-i, 3)]
    out.append(loft([W0(0, .212), W0(1, .470), W0(1.10, .474), W0(1.10, .486), W0(1, .486, .004), W0(.35, .300, .005)], 'plastic_yellow', caps=(0, 1), sharp=45)); out.append(puck((.270, .320, .045, 3), [(0, 0), (0, .001)], 'screen_black', caps=(0, 1), loc=(-.315, 0, .355)))
    wr = [profile_yz([(-.185, .440), (-.045, .440), (-.030, .610), (-.200, .610)], .250, 'plastic_red', -.315, .006), K.box((.200, .130, .004), (-.315, -.115, .6115), 'void_black'), K.box((.232, .012, .130), (-.315, -.060, .560), 'plastic_black', .003, rot=(18, 0, 0)), K.tube([(-.180, -.110, .560), (-.165, -.110, .610), (-.165, .060, .860)], .0105, 'steel', 7, corner=.03, cseg=2), K.cyl(.0155, .110, (-.165, .055, .852), 'plastic_black', 8, .004, rot=(-34, 0, 0), bseg=1)]; out += wr
    # stock on the shelves
    def spray(x, y, z, art_, rot, mat='plastic_white'): b = K.join([K.lathe([(.038, 0), (.039, .120), (.032, .150), (.014, .172)], mat, 12, sharp=50), wrap(art(art_), .0396, .025, .115, -52, 52, 6), K.box((.030, .062, .034), (0, -.010, .200), 'plastic_blue' if art_ == 'chem_a' else 'plastic_green', .006), K.cyl(.0125, .016, (0, 0, .176), 'plastic_white', 8, caps=False), K.box((.012, .010, .038), (0, -.034, .172), 'plastic_white', rot=(16, 0, 0))]); return K.xform(b, (x, y, z), (0, 0, rot))
    out += [spray(.010, -.140, .971, 'chem_a', 12), spray(.100, -.120, .971, 'chem_b', -16), spray(.240, .110, .971, 'chem_a', 40)]
    roll = lambda x, y, z, h=.21, r=.062: K.lathe([(r, 0), (r, h-.004), (r-.004, h), (.020, h)], 'paper', 13, (x, y, z), sharp=50); out += [roll(.010, -.120, .676), roll(.140, -.110, .676), roll(.260, -.115, .676, .11, .055)]; out += [K.cyl(.019, .002, (x, y, z), 'cardboard', 10) for x, y, z in ((.010, -.120, .8855), (.140, -.110, .8855), (.260, -.115, .7855))]
    out += [K.box((.200, .140, .145), (.020, -.115, .509), 'cardboard', .003, rot=(0, 0, 4)), K.box((.150, .120, .070), (.235, -.120, .471), 'plastic_teal', .008), K.box((.120, .10, .030), (.235, -.125, .521), 'fabric_tan', .010, 2, rot=(3, 0, 9))]
    # mop and broom clipped to the tower, wet-floor board hanging at the side
    out += [K.tube([(-.130, .150, .500), (-.140, .160, 1.500)], .0115, 'alu', 8), K.cyl(.0135, .15, (-.1385, .1585, 1.350), 'plastic_red', 8, .004, bseg=1), lengthways(K.tube([(-.120, -.165, .215), (-.128, -.170, 1.420)], .0110, 'wood_oak', 8))]
    fr = random.Random(9)
    for i in range(9): a = i*2.4; q = .018+.035*fr.random(); out.append(strap([(-.130, .150, .520), (-.130+q*math.cos(a), .150+q*math.sin(a)*.8, .470), (-.130+(q+.030)*math.cos(a), .150+(q+.018)*math.sin(a), .380-.05*fr.random())], (math.cos(a), math.sin(a), .1), .022, .008, 'fabric_grey', sharp=80))
    out += [K.box((.300, .055, .050), (-.125, -.166, .236), 'plastic_blue', .006), K.box((.290, .050, .030), (-.125, -.166, .215), 'fabric_black')]
    b = K.join([plate([(-.13, 0), (.13, 0), (.115, .56), (.10, .575), (-.10, .575), (-.115, .56)], .012, 'plastic_yellow', bev=.002), K.xform(label('wet', .190, .275), (0, .27, .0122), (-90, 0, 0))]); out.append(K.xform(b, (.165, .2390, .330), (90, 0, 180))); return K.join(out)

@prop('ladder_a', lod=.5, ao=.5)
def ladder_a():
    """Aluminium step ladder standing open, 2.05 m; steps on the -Y side."""
    H = 2.02; out = []; F = lambda t, s: Vector((s*lerp(.265, .185, t), lerp(-.560, -.085, t), H*t)); B = lambda t, s: Vector((s*lerp(.250, .185, t), lerp(.520, .070, t), H*t))
    for s in (-1, 1):
        for f, w, d in ((F, .024, .072), (B, .022, .046)):      # channel rails, open side in
            a, b = f(.012, s), f(1, s); y = Vector((0, d/2, 0)); v = lambda p, i, o_: Vector((p.x+s*o_, p.y+i*d/2, p.z)); prof = [(-1, -w), (-1, 0), (1, 0), (1, -w)]; out.append(loft([[v(p, i, o_) for i, o_ in prof+[(.86, -w), (.86, -.003), (-.86, -.003), (-.86, -w)]] for p in (a, b)], 'alu', sharp=30))
        out += [K.box((.036, .088, .040), tuple(F(.010, s)+Vector((-s*.012, 0, .002))), 'rubber_black'), K.box((.032, .060, .036), tuple(B(.009, s)+Vector((-s*.011, 0, .002))), 'rubber_black')]
        a, b = F(.52, s), B(.52, s); m = (a+b)/2+Vector((0, 0, .010)); out += [K.box((.004, (a-m).length+.02, .020), tuple((a+m)/2+Vector((-s*.028, 0, 0))), 'steel', rot=(math.degrees(math.atan2(m.z-a.z, m.y-a.y)), 0, 0)), K.box((.004, (b-m).length+.02, .020), tuple((b+m)/2+Vector((-s*.033, 0, 0))), 'steel', rot=(math.degrees(math.atan2(b.z-m.z, b.y-m.y)), 0, 0)), K.cyl(.007, .012, tuple(m+Vector((-s*.036, 0, 0))), 'steel', 6, rot=(0, 90, 0))]
    for i in range(7):                                          # ribbed treads, level when the ladder is open
        t = (i+1)*.128; p = F(t, 1); w = 2*p.x-.010; out.append(K.box((w, .082, .024), (0, p.y+.010, p.z), 'alu', .003)); out += [K.floor_quad(-w/2+.01, p.y+.005+k*.022, w/2-.01, p.y+.015+k*.022, p.z+.0126, 'rubber_black') for k in (-1, 0, 1)]
    for t in (.10, .33, .56, .79): p = B(t, 1); out.append(K.box((2*p.x-.006, .012, .034), (0, p.y, p.z), 'alu'))
    cap = puck((.430, .235, .030, 3), [(.006, -.045), (0, -.040), (0, .010), (.006, .018)], 'plastic_red', caps=(1, 1), sharp=45, loc=(0, -.008, H+.010)); out.append(cap); out += [K.xform(label('warn', .052, .0936), tuple(F(.70, -1)+Vector((-.0008, .001, 0))), (0, 0, -90)), K.box((.30, .10, .004), (0, -.008, H+.0285), 'rubber_black')]
    return K.xform(K.join(out), (0, .02, 0))

# ================================================================== artwork
# Painter for the `small` decal quadrant. Each function draws one rectangle of ART in its own final-pixel coordinates on
# a canvas that is Q times larger. The words are ordinary airport words; what is off about them is only their tone.
def paint(out=None):
    """Write small.png (colour) and small_r.png (roughness) to pipeline/decals, or to the folder given."""
    import os
    from PIL import Image, ImageDraw, ImageFont, ImageFilter
    import numpy as np
    from .decals import ROOT
    Q = 8; FONTS = os.path.join(ROOT, 'assets', 'fonts'); SER = '/usr/share/fonts/truetype/crosextra/Caladea-%s.ttf'; cache = {}; R = {}; pages = {}; rng = random.Random(314)
    def font(face, size):
        k = (face, size)
        if k not in cache:
            p = SER % face[6:] if face.startswith('serif-') else os.path.join(FONTS, face+'.woff2')
            cache[k] = ImageFont.truetype(p if os.path.exists(p) else os.path.join(FONTS, 'inter-700.woff2'), max(1, round(size*Q)))
        return cache[k]
    S5, S7, M4, M7, SB, SR = 'inter-500', 'inter-700', 'b612mono-400', 'b612mono-700', 'serif-Bold', 'serif-Regular'
    class Page:
        """Canvas with drawing calls in final pixels."""
        def __init__(self, name, bg, rough=.6):
            self.w, self.h = ART[name][2:]; self.im = Image.new('RGB', (self.w*Q, self.h*Q), bg); self.d = ImageDraw.Draw(self.im); self.r = Image.new('L', self.im.size, int(rough*255)); self.dr = ImageDraw.Draw(self.r); pages[name] = self
        def rect(self, x0, y0, x1, y1, c, r=0, rough=None, line=None, lw=.5):
            B = [x0*Q, y0*Q, max(x0*Q, x1*Q-1), max(y0*Q, y1*Q-1)]; self.d.rounded_rectangle(B, r*Q, fill=c, outline=line, width=max(1, round(lw*Q)))
            if rough is not None: self.dr.rounded_rectangle(B, r*Q, fill=int(rough*255))
        def poly(self, P, c): self.d.polygon([(x*Q, y*Q) for x, y in P], fill=c)
        def line(self, P, c, w, cap=True):
            self.d.line([(x*Q, y*Q) for x, y in P], fill=c, width=max(1, round(w*Q)), joint='curve')
            if cap:
                for x, y in (P[0], P[-1]): self.oval(x, y, w/2, c)
        def oval(self, x, y, r, c=None, ry=None, line=None, lw=.5): ry = ry or r; self.d.ellipse([(x-r)*Q, (y-ry)*Q, (x+r)*Q, (y+ry)*Q], fill=c, outline=line, width=max(1, round(lw*Q)))
        def text(self, x, y, s, size, c, face=S7, anchor='l', track=0, fit=None):
            """Baseline-left/middle/right text; symbols the main file lacks come from its companion subset. fit = maximum width."""
            def run(sz): return [(ch, font(face+'x' if ch in '∞→←' and not face.startswith('serif') else face, sz)) for ch in s]
            L = run(size); wid = lambda q: sum(f.getlength(ch) for ch, f in q)+track*Q*(len(s)-1)
            if fit and wid(L) > fit*Q: size *= fit*Q/wid(L); L = run(size)
            t = wid(L); px = x*Q-(0 if anchor == 'l' else t/2 if anchor == 'm' else t)
            for ch, f in L: self.d.text((px, y*Q), ch, font=f, fill=c, anchor='ls'); px += f.getlength(ch)+track*Q
        def grad(self, x0, y0, x1, y1, c0, c1):
            for i in range(int((y1-y0)*Q)): t = i/max(1, (y1-y0)*Q-1); self.d.line([(x0*Q, y0*Q+i), (x1*Q, y0*Q+i)], fill=tuple(int(lerp(a, b, t)) for a, b in zip(c0, c1)))
        def glow(self, x, y, r, c, k=1.0):
            m = Image.new('L', self.im.size, 0); ImageDraw.Draw(m).ellipse([(x-r)*Q, (y-r)*Q, (x+r)*Q, (y+r)*Q], fill=int(255*k)); m = m.filter(ImageFilter.GaussianBlur(r*Q*.5)); self.im.paste(Image.new('RGB', self.im.size, c), (0, 0), m)
        def body(self, x, y, w, n, step, c, h=.9):              # lines of type too small to read, with word gaps and ragged paragraph ends
            for i in range(n):
                xe = x+w*(rng.uniform(.35, .8) if rng.random() < .16 or i == n-1 else 1); px = x
                while px < xe-.2: q = min(xe, px+rng.uniform(1.6, 5.2)); self.rect(px, y+i*step, q, y+i*step+h, c); px = q+.7
        def bars(self, x, y, w, h, n, c, seed=1, vertical=False):    # barcode
            g = random.Random(seed); u = [g.choice((1, 1, 2, 3)) for _ in range(n*2)]; k = (h if vertical else w)/sum(u); p = 0
            for i, q in enumerate(u):
                if i % 2 == 0: self.rect(*((x, y+p*k, x+w, y+(p+q)*k) if vertical else (x+p*k, y, x+(p+q)*k, y+h)), c)
                p += q
    ink, paper, navy, yellow, white = (28, 28, 30), (226, 222, 208), (22, 34, 62), (246, 186, 22), (238, 238, 234)
    def handset(p, x, y, s, c):                                 # telephone receiver pictogram
        p.d.arc([(x-s)*Q, (y-s*.45)*Q, (x+s)*Q, (y+s*1.05)*Q], 200, 340, fill=c, width=round(s*.42*Q)); p.rect(x-s*1.06, y-.06*s, x-s*.46, y+s*.48, c, s*.12); p.rect(x+s*.46, y-.06*s, x+s*1.06, y+s*.48, c, s*.12)
    def runner(p, x, y, s, c):                                  # ISO 7010 running figure, facing left; (x, y) = hips
        p.oval(x-.20*s, y-.86*s, .155*s, c); p.line([(x-.14*s, y-.58*s), (x+.02*s, y-.05*s)], c, .27*s); p.line([(x-.12*s, y-.56*s), (x-.42*s, y-.42*s), (x-.56*s, y-.60*s)], c, .115*s); p.line([(x-.08*s, y-.56*s), (x+.26*s, y-.48*s), (x+.34*s, y-.22*s)], c, .115*s)
        p.line([(x-.02*s, y), (x-.34*s, y+.20*s), (x-.34*s, y+.62*s)], c, .15*s); p.line([(x+.04*s, y), (x+.22*s, y+.38*s), (x+.62*s, y+.44*s)], c, .15*s); p.line([(x-.34*s, y+.62*s), (x-.46*s, y+.63*s)], c, .10*s)

    # --- newspaper: a quiet front page
    p = Page('news', (222, 217, 200), .88); p.text(102, 20, 'The Morning Edition', 19, ink, SB, 'm'); p.rect(5, 24.4, 199, 25, ink); p.rect(5, 31.4, 199, 31.8, ink)
    p.text(6, 30, 'No. 3,140', 4.4, ink, SR); p.text(102, 30, '— 3:14 a.m. —', 4.4, ink, SR, 'm'); p.text(198, 30, 'One copy', 4.4, ink, SR, 'r')
    p.text(6, 48, 'Delays expected', 15.6, ink, SB, fit=112); p.text(6, 62.5, 'to continue', 15.6, ink, SB); p.text(6, 70.5, 'Passengers thanked for staying', 6.0, ink, SR, fit=110)
    p.grad(124, 36, 199, 88, (58, 58, 56), (24, 24, 24)); p.poly([(124, 70), (199, 67), (199, 88), (124, 88)], (40, 40, 39))       # night apron, one aircraft tail
    p.poly([(166, 67), (173, 48), (180, 48), (181, 68)], (120, 119, 113)); p.poly([(128, 69), (181, 62), (188, 68), (130, 72)], (92, 91, 87))
    for i in range(9): x = 128+i*8.3; p.glow(x, 66-.3*i, 1.5, (236, 233, 220)); p.rect(x-.35, 69, x+.35, 69+4+i*.9, (112, 110, 104))
    p.body(124, 90.4, 75, 2, 2.6, (120, 117, 108))
    for c in range(3): p.body(6+c*38.6, 75, 36, 29, 2.55, (112, 109, 101))
    p.rect(122.4, 99, 122.8, 150, (120, 117, 108)); p.text(126, 105.5, 'Weather', 6.0, ink, SB); p.text(126, 112.5, 'Rain. Then rain.', 5.2, ink, SR); p.rect(126, 115, 198, 115.4, ink); p.text(126, 122.5, 'Lost and found', 6.0, ink, SB); p.body(126, 125.5, 34, 10, 2.55, (112, 109, 101)); p.body(164, 117.6+7.9, 34, 10, 2.55, (112, 109, 101))
    p.rect(101.6, 0, 102.4, 152, (205, 200, 183))                # vertical fold

    # --- boarding pass
    p = Page('bpass', (240, 238, 230), .55); p.rect(0, 0, 188, 13, navy); p.text(5, 9.6, 'BOARDING PASS', 8, white, S7, track=.4); p.text(136, 9.6, 'TERMINAL ∞', 6.4, white, S7, 'r', .3); p.text(149, 9.6, 'TI 0314', 6.4, white, S7)
    f = lambda x, y, k, v, s=8.4, w=60: (p.text(x, y, k, 4.1, (104, 110, 124), S5), p.text(x, y+s+.6, v, s, ink, M7, fit=w))
    f(5, 20, 'NAME OF PASSENGER', 'PASSENGER/LAST', 8.4, 84); f(94, 20, 'DATE', '-- ---', 8.4, 42); f(5, 38, 'FROM', 'TERMINAL ∞', 8.4, 58); f(70, 38, 'TO', 'HOME', 8.4, 40); f(108, 38, 'SEAT', '3A', 8.4, 30)
    f(5, 56, 'GATE', '∞', 13); f(32, 56, 'BOARDING TIME', '03:14', 13, 50); p.bars(80, 57, 55, 17, 34, ink, 5)
    for i in range(20): p.rect(142.6, 14.5+i*3.2, 143.2, 16.3+i*3.2, (150, 150, 146))
    f(148, 20, 'NAME', 'PASSENGER/', 5.4, 36); p.text(148, 32, 'LAST', 5.4, ink, M7); f(148, 38, 'TO', 'HOME', 8.4); f(148, 56, 'GATE', '∞', 13); f(166, 56, 'SEAT', '3A', 9)

    # --- desk notice
    p = Page('notice', (244, 243, 238), .7); p.rect(0, 0, 90, 9, yellow); p.text(5, 6.8, 'INFORMATION', 5.4, ink, S7, track=.35); p.text(5, 24, 'This desk will open', 8.6, ink, S7, fit=80); p.text(5, 34, 'for you shortly.', 8.6, ink, S7); p.text(5, 45, 'Please stay where you are.', 5.4, (70, 70, 72), S5, fit=80); p.rect(5, 50, 85, 50.4, (180, 180, 176)); p.text(5, 57.2, 'Terminal ∞', 4.6, (120, 120, 118), S5)
    p = Page('push', (24, 24, 26), .4); p.text(16, 8.7, 'PUSH', 7.6, (215, 215, 210), S7, 'm', .5)

    # --- cup sleeve, printed twice round so that one face always shows
    p = Page('sleeve', (172, 128, 84), .9)
    for i in range(420): x, y = rng.uniform(0, 168), rng.uniform(0, 42); g = rng.choice((-12, 10)); p.rect(x, y, x+rng.uniform(1, 5), y+.35, (172+g, 128+g, 84+g))
    for k in (0, 84):
        c = (62, 38, 24); p.oval(k+21, 21, 14.5, None, line=c, lw=1.1); p.poly([(k+13, 17), (k+27, 17), (k+25.4, 28), (k+14.6, 28)], c); p.oval(k+27.6, 21.5, 3, None, line=c, lw=1.1)
        for j in range(3): p.line([(k+16.2+j*3.6, 14.6), (k+15.4+j*3.6, 12.6), (k+16.8+j*3.6, 10.8)], c, .8)
        p.text(k+39, 20, 'LAST', 11, c, S7); p.text(k+39, 30, 'CALL', 11, c, S7); p.text(k+39, 36.4, 'contents were hot', 4.0, c, S5)

    # --- keyboard: five rows of caps
    p = Page('keys', (9, 9, 10), .5); rows = [[1]*13+[2], [1.5]+[1]*12+[1.5], [1.8]+[1]*11+[2.2], [2.3]+[1]*10+[2.7], [1.3, 1, 1.3, 6.2, 1.3, 1, 1.3, 1.6]]
    for j, row in enumerate(rows):
        u = 124/sum(row); x = 0; y = j*8.4
        for w in row:
            p.rect(x+.55, y+.6, x+w*u-.55, y+7.8, (44, 44, 47), 1, .45); p.rect(x+1.3, y+1.1, x+w*u-1.3, y+6.4, (56, 56, 59), .8, .42)
            if w < 3: p.rect(x+2.2, y+2.2, x+2.2+rng.uniform(1.4, 2.4), y+3.7, (168, 168, 164))
            x += w*u

    # --- trolley board: a quiet advertisement
    p = Page('trolley', navy, .3); p.grad(0, 0, 140, 68, (14, 22, 42), (30, 40, 66)); p.glow(112, 34, 22, (214, 130, 48), .75); p.glow(112, 32, 9, (255, 214, 140), .95)
    p.poly([(104, 38), (120, 38), (116, 24), (108, 24)], (255, 226, 164)); p.rect(111.4, 38, 112.6, 54, (18, 18, 22)); p.rect(106, 53.4, 118, 55, (18, 18, 22), .6); p.rect(96, 55, 130, 57, (62, 38, 26))
    p.text(8, 27, 'You are', 13.5, white, S7); p.text(8, 41.5, 'nearly there.', 13.5, white, S7, fit=84); p.text(8, 58, 'Please return this trolley.', 5.4, (178, 190, 214), S5)

    # --- luggage labels
    p = Page('route', (214, 208, 190), .45); p.rect(0, 0, 54, 12, (150, 42, 34)); p.rect(0, 24, 54, 36, (30, 58, 96)); p.text(27, 9.4, 'OVERNIGHT', 7.4, white, S7, 'm', .3, 48); p.text(27, 20.8, 'TRANS-MERIDIAN', 5.8, ink, SB, 'm', fit=50); p.text(27, 32.4, 'NIGHT SERVICE', 5.6, white, S7, 'm', .2, 48)
    p = Page('hotel', (222, 188, 112), .45); p.oval(23, 23, 22.6, (28, 52, 74)); p.oval(23, 23, 20.6, (226, 196, 124)); p.oval(23, 23, 8.5, (176, 60, 36)); p.rect(3.0, 24, 43, 33, (28, 52, 74)); p.text(23, 31, 'MERIDIAN', 7.4, (240, 218, 160), S7, 'm', fit=36)
    for a in range(9): t = math.pi*a/8; p.line([(23+10.5*math.cos(t), 22-10.5*math.sin(t)), (23+15*math.cos(t), 22-15*math.sin(t))], (176, 60, 36), .9)
    p.text(23, 40, 'GRAND HOTEL', 4.3, (28, 52, 74), S7, 'm', fit=24)
    p = Page('fragile', (196, 30, 26), .4); p.rect(2, 2, 66, 34, None, 1.5, line=white, lw=.8); p.text(28, 16, 'FRAGILE', 9.6, white, S7, 'm', .2, 44); p.text(28, 26, 'please carry gently', 4.8, white, S5, 'm', fit=44)
    p.poly([(54, 8), (62, 8), (61, 16), (55, 16)], white); p.rect(57.6, 16, 58.4, 24, white); p.rect(55, 23.6, 61, 25, white); p.line([(58.4, 8), (57.2, 11), (59, 12.6), (58, 15.6)], (196, 30, 26), .6)
    p = Page('heavy', (236, 120, 24), .5); p.text(22, 11, 'HEAVY', 9.4, ink, S7, 'm', fit=38); p.text(22, 20.5, '32 kg', 7.4, ink, S7, 'm')
    p = Page('bagtag', (240, 240, 236), .5); p.rect(0, 0, 3, 116, (40, 132, 74)); p.rect(27, 0, 30, 116, (40, 132, 74)); p.bars(5, 4, 20, 34, 26, ink, 9, True); p.text(15, 53, 'HOM', 11.5, ink, S7, 'm', fit=21); p.rect(4.5, 56, 25.5, 56.6, ink)
    p.text(5, 63, 'TI 0314', 5.2, ink, S7, fit=20); p.text(5, 69, '03:14', 5.2, ink, S5); p.text(5, 75, '1 of 1', 5.2, ink, S5); p.bars(5, 79, 20, 32, 26, ink, 9, True)
    p = Page('nametag', (232, 226, 206), .4)
    for y in (12, 20, 28, 36): p.rect(3, y, 25, y+.5, (120, 112, 96))
    p.text(3, 7, 'NAME', 4.6, (90, 84, 72), S5)
    p = Page('digits', (20, 20, 22), .35)
    for i, ch in enumerate('314'): p.rect(1+i*9, .8, 9+i*9, 9.2, (206, 204, 196), .8); p.rect(1+i*9, .8, 9+i*9, 2, (120, 118, 112)); p.rect(1+i*9, 8, 9+i*9, 9.2, (120, 118, 112)); p.text(5+i*9, 7.9, ch, 7.4, ink, M7, 'm')

    # --- exit sign: figure, door and an arrow that points the other way from the other side
    g = (0, 122, 66); w_ = (236, 246, 238); p = Page('exit', (0, 0, 0), .3); runner(p, 101.5, 39, 31, (255, 255, 255)); man = np.asarray(p.im.convert('L')) > 127
    door = np.zeros_like(man); door[8*Q:65*Q, 78*Q:108*Q] = True; p.im = Image.fromarray(np.where((door ^ man)[..., None], np.uint8(w_), np.uint8(g))); p.d = ImageDraw.Draw(p.im)
    p.line([(48, 36), (20, 36)], w_, 6.4, False); p.poly([(8, 36), (28, 19.5), (28, 52.5)], w_); p.text(142, 41, 'EXIT', 13.5, w_, S7, 'm', fit=35)

    # --- telephone
    p = Page('payhead', (18, 62, 128), .3); handset(p, 16, 13, 8, white); p.text(33, 19.2, 'TELEPHONE', 14.5, white, S7, track=.8, fit=101)
    p = Page('paycard', (238, 236, 226), .35); p.rect(0, 0, 68, 14, (18, 62, 128)); p.text(5, 10, 'To call home', 7.4, white, S7, fit=58)
    for i, (a, b) in enumerate((('Lift the', 'receiver.'), ('Wait for', 'the tone.'), ('Dial the number', 'you remember.'))):
        y = 18+i*18.5; p.oval(9.5, y+7, 5, (18, 62, 128)); p.text(9.5, y+9.5, str(i+1), 7, white, S7, 'm'); p.text(18, y+5.8, a, 6.2, ink, S5, fit=46); p.text(18, y+13, b, 6.2, ink, S5)
    p.rect(4, 74, 64, 74.5, (150, 150, 146)); p.text(5, 82, 'Emergency calls are free.', 5, (150, 32, 26), S7, fit=58); p.text(5, 87.6, 'Please be brief.', 4.4, (90, 90, 90), S5)
    p = Page('keypad', (58, 60, 62), .35); L = '123456789*0#'
    for i, ch in enumerate(L): x, y = (i % 3)*18, (i//3)*17; p.rect(x, y, x+18, y+17, (150, 152, 152), 0, .3); p.rect(x+1.2, y+1.2, x+16.8, y+15.8, (182, 184, 183), 1.4, .28); p.text(x+9, y+12.6, ch, 10.5, (20, 20, 22), S7, 'm')
    p = Page('lcd', (96, 122, 88), .2); p.text(3, 7.2, 'LIFT RECEIVER', 5.6, (18, 30, 20), M7, fit=48); p.text(3, 14, '03:14', 5.8, (18, 30, 20), M7); p.text(51, 14, '0.00', 5.8, (18, 30, 20), M7, 'r')
    p = Page('oos', (242, 240, 232), .8); p.text(35, 17, 'OUT OF', 11.5, (176, 28, 24), S7, 'm'); p.text(35, 29, 'SERVICE', 11.5, (176, 28, 24), S7, 'm'); p.text(35, 38, 'An engineer has been', 4.8, ink, S5, 'm', fit=60); p.text(35, 43.6, 'informed of you.', 4.8, ink, S5, 'm')
    for x in (30, 40): p.rect(x-6, 0, x+6, 3.4, (214, 208, 180))

    # --- agent's screens
    p = Page('mon_a', (4, 9, 14), .12); G, A, D = (120, 226, 150), (244, 176, 62), (70, 120, 96); p.rect(0, 0, 132, 10, (18, 52, 74)); p.text(4, 7.4, 'BOARDING CONTROL', 6, (206, 224, 230), M7, fit=76); p.text(128, 7.4, '03:14', 6, (206, 224, 230), M7, 'r')
    for i, (k, v, c) in enumerate((('FLIGHT', 'TI 0314', G), ('TO', 'HOME', G), ('GATE', '∞', G), ('BOOKED', '001', G), ('BOARDED', '000', G), ('REMAINING', '001', A))): y = 19.5+i*8.6; p.text(5, y, k, 6.2, D, M4); p.text(66, y, v, 6.6, c, M7)
    p.rect(5, 66.5, 127, 67, D); p.text(5, 75.4, 'HOLD DOORS?  Y / Y', 6.2, A, M7); p.rect(76, 70.2, 80, 76, A)
    p = Page('mon_b', (9, 13, 22), .12); p.text(5, 9, 'SEAT MAP', 6, (190, 204, 222), S7); p.text(127, 9, 'TI 0314', 6, (190, 204, 222), S5, 'r')
    for r in range(6):
        for c in range(14): x, y = 9+c*8.2, 17+r*8+(6 if r > 2 else 0); on = (r, c) == (0, 2); p.rect(x, y, x+6.4, y+6.2, (244, 176, 62) if on else (34, 52, 78), 1.2)
    p.text(5, 77, '1 passenger, 83 vacant', 5.6, (244, 176, 62), S5)

    # --- phone lock screen
    p = Page('phone', (10, 12, 20), .1); p.grad(0, 0, 48, 98, (16, 22, 40), (44, 32, 40)); p.text(24, 27, '3:14', 17, white, S5, 'm'); p.text(24, 34, 'No service', 4.6, (176, 180, 192), S5, 'm')
    for i, (a, b) in enumerate((('Home', 'Missed call'), ('Home', 'Missed call (7)'))): y = 44+i*17; p.rect(4, y, 44, y+14.5, (60, 62, 78), 3); p.oval(9.6, y+7.2, 3.2, (90, 170, 110)); p.text(15, y+6.4, a, 4.9, white, S7); p.text(15, y+12, b, 4.4, (206, 208, 216), S5, fit=27)
    p.rect(16, 93, 32, 94, (200, 200, 206), .5)

    # --- water, magazine, book, passport
    p = Page('water', (224, 234, 238), .35)
    for k in (0, 62): p.poly([(k+4, 24), (k+14, 11), (k+19, 17), (k+25, 8), (k+36, 24)], (92, 140, 176)); p.poly([(k+14, 11), (k+16.4, 14), (k+12, 14)], white); p.poly([(k+25, 8), (k+28, 12.4), (k+22.4, 12.4)], white); p.text(k+33, 15, 'STILL', 9.6, (20, 58, 104), S7, fit=27); p.text(k+38.5, 21.5, 'water', 5.6, (20, 58, 104), S5)
    p.rect(0, 26.5, 124, 31, (20, 58, 104)); p.rect(0, 0, 124, 2.4, (20, 58, 104))
    p = Page('mag', (18, 24, 44), .28); p.grad(0, 0, 92, 122, (16, 24, 48), (52, 58, 84)); p.rect(18, 34, 74, 108, (8, 10, 18), 20); p.grad(22, 38, 70, 104, (22, 34, 66), (206, 132, 74)); m = Image.new('L', p.im.size, 255); ImageDraw.Draw(m).rounded_rectangle([22*Q, 38*Q, 70*Q, 104*Q], 17*Q, fill=0)
    e = Image.new('RGB', p.im.size, (30, 38, 64)); ed = ImageDraw.Draw(e); [ed.line([(0, i), (92*Q, i)], fill=tuple(int(lerp(a, b, i/(122*Q))) for a, b in zip((16, 24, 48), (52, 58, 84)))) for i in range(122*Q)]; ed.rounded_rectangle([18*Q, 34*Q, 74*Q, 108*Q], 20*Q, fill=(8, 10, 18)); p.im.paste(e, (0, 0), m); p.d = ImageDraw.Draw(p.im)
    p.poly([(30, 92), (62, 86), (62, 88), (34, 97)], (26, 26, 40)); p.oval(46, 78, 5, (252, 214, 150)); p.text(46, 18, 'MERIDIAN', 16.5, (238, 232, 216), SB, 'm', .2, 84); p.text(46, 26.5, 'The art of waiting', 6.6, (238, 206, 150), SR, 'm'); p.text(5, 117.6, 'Your copy. Please leave it here.', 4.8, (216, 216, 220), S5, fit=80)
    p = Page('book', (232, 224, 202), .85); p.text(38, 9, 'THE LONG CONNECTION', 4, (110, 102, 86), SR, 'm', .3); p.body(8, 15, 60, 30, 2.85, (118, 110, 94), 1.0); p.text(38, 107, '314', 5, (90, 84, 70), SR, 'm')
    p = Page('passport', (86, 20, 26), .55); gold = (206, 168, 92); p.text(23, 13, 'PASSPORT', 6.6, gold, SB, 'm', .3, 36); p.oval(23, 32, 10, None, line=gold, lw=1); p.oval(23, 32, 4.4, None, ry=10, line=gold, lw=.8); p.line([(13, 32), (33, 32)], gold, .8); p.text(23, 54, 'TERMINAL ∞', 4.4, gold, S7, 'm', .2, 34)

    # --- safety, service and equipment labels
    red = (178, 24, 20); p = Page('extlabel', (238, 234, 222), .4); p.rect(0, 0, 54, 17, red); p.text(27, 8, 'FIRE', 7.6, white, S7, 'm', .4); p.text(27, 14.6, 'EXTINGUISHER', 5.4, white, S7, 'm', fit=48); p.text(27, 26, 'FOAM  6 L', 7, ink, S7, 'm')
    for i, t in enumerate(('Pull pin', 'Aim low', 'Squeeze')): x = 3+i*16.6; p.rect(x, 30, x+15, 44, (206, 202, 190), 1); p.line([(x+4, 40), (x+7.5, 34.5), (x+11, 40)], red, 1.4); p.text(x+7.5, 49.6, t, 3.8, ink, S5, 'm', fit=15)
    for i, ch in enumerate('AB'): p.rect(12+i*16, 52.6, 26+i*16, 63.4, (40, 40, 42), 1); p.text(19+i*16, 61, ch, 8.4, white, S7, 'm')
    p = Page('extsign', red, .35); p.rect(1.6, 1.6, 44.4, 44.4, None, 1.4, line=white, lw=.9); p.rect(18, 17, 28.5, 39.5, white, 2.6); p.rect(20.6, 12.6, 26, 17, white, .8); p.line([(20, 11.5), (30, 9)], white, 2); p.line([(20, 13), (14, 17), (13, 27)], white, 1.8); p.poly([(36, 39), (32.6, 33), (35.4, 27), (36.4, 30), (38.6, 24), (41.4, 34), (39.6, 39)], white)
    p = Page('gauge', (236, 234, 226), .15); p.d.pieslice([2*Q, 2*Q, 22*Q, 22*Q], 200, 265, fill=red); p.d.pieslice([2*Q, 2*Q, 22*Q, 22*Q], 265, 340, fill=(44, 140, 70)); p.oval(12, 12, 6.4, (236, 234, 226)); p.line([(12, 13.5), (15.4, 5.2)], ink, 1.1); p.oval(12, 13, 1.6, ink)
    p = Page('warn', yellow, .45); p.poly([(15, 3), (26, 21), (4, 21)], ink); p.poly([(15, 7), (22.6, 19.2), (7.4, 19.2)], yellow); p.rect(14.1, 10.4, 15.9, 15.4, ink, .6); p.oval(15, 17.2, 1.0, ink); p.text(15, 28.5, 'CAUTION', 6, ink, S7, 'm', fit=26); p.body(3, 32, 24, 5, 2.5, (70, 60, 26), 1.0); p.text(15, 50.4, 'MAX 150 kg', 4.6, ink, S7, 'm', fit=25)
    p = Page('assist', (18, 62, 128), .4); p.text(38, 12, 'PASSENGER ASSISTANCE', 6.4, white, S7, 'm', fit=70)
    p = Page('asset', (206, 206, 200), .35); p.text(3, 5.4, 'PROPERTY OF TERMINAL ∞', 3.8, ink, S7, fit=40); p.bars(3, 7, 40, 6, 30, ink, 3); p.text(3, 17, '000 314', 3.8, ink, M7)
    p = Page('wet', yellow, .4); p.poly([(38, 5), (71, 62), (5, 62)], ink); p.poly([(38, 13), (64, 58), (12, 58)], yellow); p.oval(42.6, 27.6, 3.1, ink); p.line([(40.2, 33.4), (35.2, 43)], ink, 4.8); p.line([(40.6, 33), (46.4, 37), (49.4, 34.4)], ink, 2.0); p.line([(39, 33.6), (32, 36.6), (27.6, 34.6)], ink, 2.0); p.line([(35.2, 43), (42.6, 47), (48.4, 43.8)], ink, 2.8); p.line([(35.2, 43), (31.4, 49.6), (24.4, 50.4)], ink, 2.8)
    for i in range(3): p.line([(20+i*13, 55.4), (26+i*13, 55.4)], ink, 1.3)
    p.text(38, 78, 'CAUTION', 14.6, ink, S7, 'm', .3, 66); p.text(38, 91, 'WET FLOOR', 11.4, ink, S7, 'm', .1, 66); p.text(38, 102, 'Watch your step', 6.6, ink, S5, 'm')
    blue = (18, 74, 156); p = Page('isa', blue, .35); p.rect(1.6, 1.6, 40.4, 40.4, None, 2.4, line=white, lw=.9); p.oval(18.6, 9.2, 2.9, white); p.line([(18.8, 14), (20, 24), (28, 24.6), (31.5, 33), (34.5, 32)], white, 2.7); p.line([(19.4, 18), (27, 18.6)], white, 2.2); p.d.arc([9.4*Q, 17*Q, 27.4*Q, 35*Q], 25, 262, fill=white, width=round(2.4*Q))
    for n, c, t, s in (('chem_a', (40, 110, 176), 'GLASS', 'No. 3'), ('chem_b', (58, 128, 60), 'FLOOR', 'No. 14')): p = Page(n, (236, 236, 230), .4); p.rect(0, 0, 32, 13, c); p.text(16, 10, t, 7.8, white, S7, 'm', fit=28); p.text(16, 21.5, s, 6.6, ink, S7, 'm'); p.body(3, 25, 26, 3, 2.3, (120, 120, 116)); p.poly([(8, 34), (12, 38), (8, 42), (4, 38)], red); p.poly([(8, 35.6), (10.4, 38), (8, 40.4), (5.6, 38)], white)
    for n, c, t in (('bin_paper', (24, 86, 160), 'PAPER'), ('bin_plastic', (238, 178, 16), 'CANS & BOTTLES'), ('bin_waste', (52, 54, 58), 'EVERYTHING ELSE')):
        p = Page(n, c, .4); k = ink if n == 'bin_plastic' else white; p.text(33, 37, t, 7, k, S7, 'm', fit=60)
        if n == 'bin_paper': [p.rect(24+i*3.2, 6+i*2, 36+i*3.2, 21+i*2, c, line=k, lw=1.2) for i in range(3)]; [p.rect(33, 14+i*2.8, 39.6, 14.9+i*2.8, k) for i in range(3)]
        elif n == 'bin_plastic': p.rect(24, 12, 31, 26, k, 1.4); p.rect(26, 7.4, 29, 12, k); p.rect(35, 11, 43, 26, k, 1.4); p.rect(36.2, 12.4, 41.8, 13.3, c)
        else: p.poly([(25, 11), (41, 11), (39.4, 27), (26.6, 27)], k); p.rect(23.6, 7.6, 42.4, 9.8, k, .8); [p.rect(28.6+i*3.7, 13.4, 29.8+i*3.7, 24.4, c) for i in range(3)]
    p = Page('charge', (12, 18, 22), .3); p.poly([(23, 5), (11, 24), (19, 24), (16, 38), (29, 18), (21, 18)], (120, 232, 170)); p.text(20, 48, 'CHARGE', 6.8, (206, 226, 216), S7, 'm', fit=35)
    p = Page('socket', (214, 214, 208), .4); p.rect(1.4, 1.4, 40.6, 40.6, (226, 226, 220), 3, line=(160, 160, 156), lw=.6); k = (22, 22, 24); p.oval(21, 15.5, 12, (206, 206, 200), line=(150, 150, 146)); [p.oval(21+s*5.4, 15.5, 1.7, k) for s in (-1, 1)]; [p.rect(21+s*5.4-.7, 11.4, 21+s*5.4+.7, 19.6, k, .4) for s in (-1, 1)]; p.rect(19.8, 7, 22.2, 11, k, .6)
    for x in (9.4, 23.4): p.rect(x, 31.4, x+9.4, 35.6, k, .5); p.rect(x+1.2, 33.4, x+8.2, 34.8, (190, 190, 186))
    p = Page('toywin', (232, 232, 226), .3)
    for i in range(13): p.rect(2+i*4.8, 3, 4.9+i*4.8, 7.2, (34, 44, 58), 1)
    # --- surfaces: clock glass lit from its rim, and a coffee stain
    p = Page('dial', (0, 0, 0), .25); n = 64*Q; Y, X = np.mgrid[0:n, 0:n]; r = np.hypot(X-n/2, Y-n/2)/(n/2); v = np.clip(1.0-.16*np.clip(1-r, 0, 1)**1.2-.42*np.clip((r-.90)/.12, 0, 1), 0, 1)*(1+.02*(Y/n-.5)); p.im = Image.fromarray((np.stack([238*v, 236*v, 220*v], 2)).clip(0, 255).astype(np.uint8))
    p = Page('coffee', (0, 0, 0), .06); n = 36*Q; Y, X = np.mgrid[0:n, 0:n]; r = np.hypot(X-n/2, Y-n/2)/(n/2); v = np.clip((r-.55)/.45, 0, 1); p.im = Image.fromarray(np.stack([56-8*v, 33-6*v, 17-4*v], 2).clip(0, 255).astype(np.uint8))

    A = np.full((512, 512, 3), 128, np.uint8); B = np.full((512, 512), 128, np.uint8)
    for name, (x, y, w, h) in ART.items():
        q = pages[name]; a = np.asarray(q.im.resize((w, h), Image.LANCZOS)); b = np.asarray(q.r.resize((w, h), Image.BOX)); pad = lambda m: np.pad(m, ((2, 2), (2, 2))+((0, 0),)*(m.ndim-2), mode='edge')
        A[y-2:y+h+2, x-2:x+w+2] = pad(a); B[y-2:y+h+2, x-2:x+w+2] = pad(b)     # two pixels of bleed against filtering and compression
    d = out or os.path.join(ROOT, 'pipeline', 'decals'); os.makedirs(d, exist_ok=True); Image.fromarray(A).save(os.path.join(d, 'small.png'), optimize=True); Image.fromarray(B).save(os.path.join(d, 'small_r.png'), optimize=True); print('painted', len(ART), 'pieces into', d)

if __name__ == '__main__': paint()
