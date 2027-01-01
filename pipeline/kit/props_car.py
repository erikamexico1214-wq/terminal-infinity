"""The car one can win: a Tarn 1100 L, a small three-door hatchback of 1983 by a make that never existed, and what it stands on.

The outside is made the way the real one was. There are a few large master surfaces (the skirt around the lower body, bonnet, roof, side
glass, windscreen, tailgate), all of them formulas and all of them crowned, and every panel is a piece cut out of one of them: outline, holes,
an edge rolled over by a few millimetres, a gap to the next. Normals come from the formula and not from the triangles, so the reflection of a
ceiling tube runs from wing to door to quarter panel without a kink however few triangles there are.

Everything here is written in the car's own frame as docs/CAR.md has it, which is three.js' frame: x to the LEFT of the car, y up, z forward,
origin on the ground between the axles. `T` turns points into Blender's axes. src/game/car_view.js gives some materials another meaning:
paint_red is clear-coated, fabric_tan is a checked tweed, decal and decal_emit show the car's own artwork (ART), glass_clear, glass_rose,
glass_amber and glass_blue are the lenses of headlamps, tail lamps, indicators and reversing lamps (UVs: metres from the middle of the lens).

   blpy pipeline/export_props.py --lib car
"""
import math, random
import bpy, bmesh
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt
from scipy.interpolate import PchipInterpolator as Pchip
from . import core as K, materials as MT
from .registry import prop
from .props_equipment import loft

PAINT, BLACK, GRAIN, SEAL, TWEED, VINYL, HEAD, CARPET, STEELY, DARK = 'paint_red', 'plastic_black', 'leather_black', 'rubber_black', 'fabric_tan', 'leather_black', 'plaster_warm', 'fabric_black', 'plastic_silver', 'void_black'
AXLE, WHEEL_R, ARCH = 1.12, .27, .318
HINGE = (-.742, .72)                                            # x, z of the driver's door hinge
WHEEL_AT, WHEEL_TILT = (-.34, .80, .28), 28
DIALS = dict(tilt=20, speed=(-.395, .820, .560), rev=(-.285, .820, .560), fuel=(-.4645, .8000, .5527), temp=(-.2155, .8000, .5527), clock=(-.2155, .8490, .5706), r=.047, small=.0205)        # centre of every face; they all look at the driver
ART_W, ART_H = 1024, 2048
ART = dict(speed=(0, 0, 256, 256), rev=(256, 0, 256, 256), fuel=(512, 0, 128, 128), temp=(640, 0, 128, 128), clock=(768, 0, 128, 128), boss=(896, 0, 128, 128), tell=(512, 128, 384, 48), radio=(512, 176, 512, 144),
           heater=(512, 320, 384, 64), front=(0, 256, 512, 112), rear=(0, 368, 512, 112), name=(512, 384, 256, 64), name_rear=(768, 384, 256, 64), tag=(0, 480, 128, 240), rosette=(128, 480, 256, 256), disc=(384, 480, 128, 128),
           board=(0, 1024, 604, 1024))

T = lambda p: (p[0], -p[2], p[1])
def xf(o, loc=(0, 0, 0), rx=0, ry=0, rz=0):
    """Turn around the car's x, then z, then y axis (degrees), then move: all in the car's frame."""
    if rx: K.xform(o, rot=(rx, 0, 0))
    if rz: K.xform(o, rot=(0, -rz, 0))
    return K.xform(o, T(loc), (0, 0, ry))

# ====================================================================================================================
# A mesh with its own normals, and panels cut out of formulas
# ====================================================================================================================
class Skin:
    """Triangles with normals that were worked out, not guessed from the faces."""
    def __init__(s): s.P, s.N, s.U, s.F, s.M, s.n = [], [], [], [], [], 0
    def add(s, P, N, U, F, mat):
        P, N, U, F = np.asarray(P, float), np.asarray(N, float), np.asarray(U, float), np.asarray(F, int).reshape(-1, 3); g = np.cross(P[F[:, 1]]-P[F[:, 0]], P[F[:, 2]]-P[F[:, 0]])
        F = F[np.linalg.norm(g, axis=1) > 1e-10]; g = np.cross(P[F[:, 1]]-P[F[:, 0]], P[F[:, 2]]-P[F[:, 0]]); back = (g*N[F].sum(1)).sum(1) < 0; F[back] = F[back][:, ::-1]                   # every triangle faces where its normals point
        s.P.append(P); s.N.append(N); s.U.append(U); s.F.append(F+s.n); s.M += [mat]*len(F); s.n += len(P)
    def mirrored(s):
        o = Skin(); o.n, o.M = s.n, list(s.M); o.P = [p*(-1, 1, 1) for p in s.P]; o.N = [n*(-1, 1, 1) for n in s.N]; o.U = [u.copy() for u in s.U]; o.F = [f[:, ::-1].copy() for f in s.F]; return o
    def __iadd__(s, o): s.P += o.P; s.N += o.N; s.U += o.U; s.F += [f+s.n for f in o.F]; s.M += o.M; s.n += o.n; return s
    def mesh(s, name='skin'):
        P, N, U, F = np.concatenate(s.P), np.concatenate(s.N), np.concatenate(s.U), np.concatenate(s.F); me = bpy.data.meshes.new(name); me.from_pydata([T(p) for p in P], [], F.tolist()); mats = list(dict.fromkeys(s.M))
        for m in mats: me.materials.append(MT.mat(m))
        me.polygons.foreach_set('material_index', [mats.index(m) for m in s.M]); l = me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv', U[F.ravel()].astype(np.float32).ravel()); me.polygons.foreach_set('use_smooth', [True]*len(F)); me.update()
        N = N/np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); assert len(me.polygons) == len(F); me.normals_split_custom_set([T(N[i]) for i in F.ravel()]); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o

def unit(v): return v/np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
def normals(f, Q, out):
    """Normal of the surface f(a, b) at the parameters Q, on the side of `out`."""
    h = 2e-3; a, b = Q[:, 0], Q[:, 1]; n = unit(np.cross(f(a+h, b)-f(a-h, b), f(a, b+h)-f(a, b-h))); P = f(a, b); s = np.sign((n*out(P)).sum(1)); s[s == 0] = 1; return n*(s if (s > 0).mean() not in (0, 1) else s)[:, None]
OUT = lambda P: P-np.stack([P[:, 0]*.0, np.full(len(P), .62), np.clip(P[:, 2], -1.1, 1.1)], 1)
def rounded(pts, r, seg=4):
    """A closed outline with its corners rounded; r is one radius or one for every corner."""
    n = len(pts); out = []; P = np.asarray(pts, float)
    for i in range(n):
        q = r[i] if isinstance(r, (list, tuple)) else r; p = P[i]
        if q <= 0: out.append(p); continue
        a, b = P[i-1]-p, P[(i+1)%n]-p; la, lb = np.linalg.norm(a), np.linalg.norm(b); a /= la; b /= lb; ang = math.acos(max(-1, min(1, a@b))); d = min(q/math.tan(ang/2), la*.49, lb*.49)
        for k in range(seg+1): t = k/seg; out.append((p+a*d)*(1-t)**2+p*2*t*(1-t)+(p+b*d)*t*t)
    return np.array(out)
def ccw(P): P = np.asarray(P, float); x, y = P[:, 0], P[:, 1]; return P if (x*np.roll(y, -1)-np.roll(x, -1)*y).sum() > 0 else P[::-1]
def dense(P, step):
    """Points along an outline, no two further apart than step (a number, or a function of the place)."""
    out = []
    for i in range(len(P)):
        a, b = P[i], P[(i+1)%len(P)]; L = np.linalg.norm(b-a); m = (a+b)/2; s = step(m) if callable(step) else step; n = max(1, math.ceil(L/s-1e-6)); out += [a+(b-a)*k/n for k in range(n)] if L > 1e-6 else []
    return np.array(out)
def side_of(P):
    """Inward direction at every point of a counter-clockwise outline, lengthened in corners so that an inset keeps its width."""
    a, b = unit(P-np.roll(P, 1, 0)), unit(np.roll(P, -1, 0)-P); na, nb = np.stack([-a[:, 1], a[:, 0]], 1), np.stack([-b[:, 1], b[:, 0]], 1); m = unit(na+nb); return m/np.maximum((m*na).sum(1, keepdims=True), .5)
def inside(P, q):
    x, y = q[:, 0], q[:, 1]; c = np.zeros(len(q), bool)
    for i in range(len(P)): (x0, y0), (x1, y1) = P[i-1], P[i]; c ^= ((y0 > y) != (y1 > y)) & (x < (x1-x0)*(y-y0)/((y1-y0) or 1e-12)+x0)
    return c
def near(P, q, d):
    A, B = P, np.roll(P, -1, 0); e = B-A; l = (e*e).sum(1); best = np.full(len(q), 9.)
    for a, v, m in zip(A, e, l): t = np.clip(((q-a)@v)/max(m, 1e-12), 0, 1); best = np.minimum(best, np.linalg.norm(q-a-t[:, None]*v, axis=1))
    return best < d

def cut(S, f, outline, mat, holes=(), rows=(), step=.08, gap=.0022, edge=.0035, depth=.013, off=0., out=OUT, inner=None, rim=None, uv=None, flip=False):
    """A panel: the piece of the surface f inside `outline` and outside `holes`, `off` metres in front of it, rolled over at its edges.
    rows: lines of points inside it, [(a, b), ...] each, for where the surface bends; inner: (distance, material) of its back; rim: material of the edge."""
    loops = [ccw(outline)]+[ccw(h)[::-1] for h in holes]; loops = [dense(l, step) for l in loops]; loops = [l+side_of(l)*gap for l in loops]; flat = [l+side_of(l)*edge for l in loops]; sgn = -1 if flip else 1; fixed = np.concatenate(flat)
    V = [Vector(p) for l in flat for p in l]; E = []; k = 0
    for l in flat: E += [(k+i, k+(i+1)%len(l)) for i in range(len(l))]; k += len(l)
    good = lambda q, m: inside(flat[0], q) & ~near(flat[0], q, m) & ~np.any([inside(h[::-1], q) | near(h, q, m) for h in flat[1:]] or [np.zeros(len(q), bool)], axis=0)
    for r in rows:
        r = np.asarray(r, float); ok = good(r, .006); last = None
        for p, g in zip(r, ok):
            if not g: last = None; continue
            V.append(Vector(p)); 
            if last is not None: E.append((last, len(V)-1))
            last = len(V)-1
    co, _, F, *_ = delaunay_2d_cdt(V, E, [], 0, 1e-7); Q = np.array([tuple(p) for p in co]); F = np.array([f_ for f_ in F if len(f_) == 3]); c = Q[F].mean(1); keep = inside(flat[0], c)
    for h in flat[1:]: keep &= ~inside(h, c)
    F = F[keep]; UV = uv or (lambda q, P: q)
    def place(q, d, tilt=None): n = normals(f, q, out)*sgn; P = f(q[:, 0], q[:, 1])+n*d; return P, n
    P, n = place(Q, off); S.add(P, n, UV(Q, P), F, mat)
    if inner: 
        d, m = inner; P, n = place(Q, off-d); S.add(P, -n, UV(Q, P), F, m)
    if edge:
        for a, l in zip(flat, loops):
            m = len(l); P0, n0 = place(a, off); P1, n1 = place(l, off); e = unit(P1-P0-n0*((P1-P0)*n0).sum(1, keepdims=True)); ring = [(P0, n0), (P1-n1*edge*.75, unit(e+.25*n0)), (P1-n1*depth, e)]
            s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P1, axis=0), axis=1))]); idx = lambda r, i: r*m+i%m
            S.add(np.concatenate([r[0] for r in ring]), np.concatenate([r[1] for r in ring]), np.concatenate([np.stack([s, np.full(m, .004*k)], 1) for k in range(3)]), [t for r in range(2) for i in range(m) for t in ((idx(r, i), idx(r, i+1), idx(r+1, i+1)), (idx(r, i), idx(r+1, i+1), idx(r+1, i)))], rim or mat)
    return S

def sheet(S, f, A, B, mat, out=OUT, flip=False, off=0., uv=None):
    """The whole surface f over a grid of parameters."""
    a, b = np.meshgrid(A, B, indexing='ij'); q = np.stack([a.ravel(), b.ravel()], 1); n = normals(f, q, out)*(-1 if flip else 1); w = len(B); P = f(q[:, 0], q[:, 1])+n*off
    S.add(P, n, q if uv is None else uv(q, P), [t for i in range(len(A)-1) for j in range(w-1) for t in ((i*w+j, i*w+w+j, i*w+w+j+1), (i*w+j, i*w+w+j+1, i*w+j+1))], mat); return S

def jamb(S, f, line, wide, off, mat, closed=True, out=OUT, step=.10):
    """What one sees in a gap between two panels, and around an open door: a strip that runs under the line."""
    l = dense(ccw(line), step); m = len(l); d = side_of(l)*wide/2; P = []; N = []
    for k in (-1, 1): q = l+d*k; n = normals(f, q, out); P.append(f(q[:, 0], q[:, 1])+n*off); N.append(n)
    S.add(np.concatenate(P), np.concatenate(N), np.concatenate([l, l+d]), [t for i in range(m if closed else m-1) for t in ((i, (i+1)%m, m+(i+1)%m), (i, m+(i+1)%m, m+i))], mat); return S

def rope(pts, r, mat, seg=6, flat=1., **kw):
    """A bar along points of the car's frame; flat < 1 squashes it."""
    return K.sweep([(r*math.cos(2*math.pi*i/seg+.3)*flat, r*math.sin(2*math.pi*i/seg+.3)) for i in range(seg)], [T(p) for p in pts], mat, sharp=70, **kw)

# ====================================================================================================================
# The master surfaces
# ====================================================================================================================
def _plan():
    """Half of the outline seen from above, from the middle of the front over the left side to the middle of the back: tables over its length."""
    x = np.linspace(0, .7, 60); front = np.stack([x, 1.772-.060*(x/.7)**2], 1); z = np.linspace(1.70, -1.60, 300); side = np.stack([.777-.010*(z/1.7)**2-.018*np.abs(z/1.7)**4, z], 1); x = np.linspace(.7, 0, 60); rear = np.stack([x, -1.668+.052*(x/.7)**2], 1)
    def corner(a, b, r):
        a0, b0 = a[np.linalg.norm(a-C, axis=1) > r], b[np.linalg.norm(b-C, axis=1) > r]; t = np.linspace(0, 1, 40)[1:-1, None]; return a0, a0[-1]*(1-t)**2+C*2*t*(1-t)+b0[0]*t*t, b0
    C = np.array([.749, 1.704]); a, c1, s = corner(front, side, .135); C = np.array([.749, -1.606]); s, c2, b = corner(s, rear, .120); P = np.concatenate([a, c1, s, c2, b])
    u = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); U = np.linspace(0, u[-1], 1600); P = np.stack([np.interp(U, u, P[:, i]) for i in (0, 1)], 1); k = np.hanning(33); k /= k.sum()
    pad = np.concatenate([P[1:20][::-1]*(-1, 1), P, P[-20:-1][::-1]*(-1, 1)]); P = np.stack([np.convolve(pad[:, i], k, 'same') for i in (0, 1)], 1)[19:-19]; t = unit(np.gradient(P, axis=0)); return U, P, np.stack([-t[:, 1], t[:, 0]], 1)
PU, PP, PN = _plan(); UM = PU[-1]; _mid = slice(200, 1400)
U = lambda z: float(np.interp(-z, -PP[_mid, 1], PU[_mid]))      # place along the outline of a point at z on the side
UX = lambda x, front=True: float(np.interp(x, PP[:260, 0], PU[:260])) if front else float(np.interp(x, PP[:-260:-1, 0], PU[:-260:-1]))
_belt = Pchip([-1.75, -1.5, -.3, .72, .86, 1.3, 1.58, 1.80], [.932, .928, .908, .899, .892, .853, .815, .788]); RS, PHI = .030, math.radians(78)
belt = lambda u: _belt(np.interp(np.abs(u), PU, PP[:, 1]))
soft = lambda t: (lambda q: q*q*(3-2*q))(np.clip(t, 0, 1))
def skirt(u, v):
    """Lower body. u: metres along the outline, negative on the right; v: height, and from just under the waist on metres over the shoulder and inwards."""
    u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)); a = np.abs(u); s = np.where(u < 0, -1, 1); cx, cz, nx, nz = (np.interp(a, PU, q) for q in (PP[:, 0], PP[:, 1], PN[:, 0], PN[:, 1])); vb = belt(u)-RS; y = np.minimum(v, vb); t = np.maximum(0, v-vb)
    low, high = np.maximum(0, .52-y), np.maximum(0, y-.52); ds = .20*low**2+1.1*np.maximum(0, .30-y)**2+.15*high**2+.14*np.logaddexp(0, (y-.735)/.008)*.008; df = .55*np.maximum(0, .42-y)**2+.10*high+.25*high**2; dr = .40*np.maximum(0, .42-y)**2+.05*high+.12*high**2
    w = nx*nx; d = w*ds+(1-w)*np.where(nz > 0, df, dr)
    for c in (AXLE, -AXLE): d = d-.0105*w*soft((.405-np.hypot(cz-c, v-WHEEL_R))/.075)          # the metal around the wheels is drawn out a little
    ph = np.minimum(t/RS, PHI); rest = np.maximum(0, t-RS*PHI); d = d+RS*(1-np.cos(ph))+rest*math.sin(PHI); y = y+RS*np.sin(ph)+rest*math.cos(PHI); return np.stack([s*(cx-nx*d), y, cz-nz*d], -1)
back = lambda w, v: skirt(np.where(np.asarray(w) > 0, -1, 1)*(UM-np.abs(w)), v)          # the same, counted from the middle of the back: w > 0 is the right side
top = lambda u, more=0.: float(belt(u))-RS+RS*PHI+more
WING = .028                                                     # how far the wings reach over towards the bonnet
def bonnet(x, z):
    x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float)); k = 1-np.clip((z-.78)/.945, 0, 1)**3; return np.stack([x, _belt(z)+.0055+.047*(1-(x/.67)**2)*k+.0055*soft((.325-np.abs(x))/.035)*soft((1.66-z)/.25), z], -1)
def roof(x, z): x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float)); return np.stack([x, 1.380-.036*(np.abs(x)/.56)**2.2-.030*((z+.45)/.8)**2, z], -1)
def flank(z, y):
    """Side windows and everything around them, left."""
    z, y = np.broadcast_arrays(np.asarray(z, float), np.asarray(y, float)); h = y-_belt(z); s = np.clip(h/.41, -.1, 1.1); return np.stack([.7145-.013*((z+.1)/1.3)**2-h*.262+.030*s*(1-s), y, z], -1)
def screen(x, y): x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float)); s = (y-.938)/.40; return np.stack([x, y, .802-(y-.938)*1.16-.075*(x/.6)**2+.020*s*(1-s)], -1)
def hatch(x, y): x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float)); s = (y-.935)/.39; return np.stack([x, y, -1.607+(y-.935)*.80+.060*(x/.6)**2-.045*s*(1-s)], -1)
UP, LEFT, AHEAD, ASTERN = (lambda v: lambda P: np.broadcast_to(np.array(v, float), P.shape))((0, 1, 0)), (lambda P: np.broadcast_to(np.array((1., .2, 0)), P.shape)), (lambda P: np.broadcast_to(np.array((0., .5, 1)), P.shape)), (lambda P: np.broadcast_to(np.array((0., .5, -1)), P.shape))

def _meet(a, b, lo, hi):
    """Where a(t) crosses b(t) for t between lo and hi."""
    for _ in range(40):
        m = (lo+hi)/2
        if (a(lo)-b(lo))*(a(m)-b(m)) <= 0: hi = m
        else: lo = m
    return (lo+hi)/2
def _edges():
    """Lines in which the upper surfaces meet: roof with flank, and both pillars, as points of the car."""
    rail = [(lambda y: flank(z, y))(_meet(lambda y: y, lambda y: float(roof(flank(z, y)[0], z)[1]), 1.2, 1.42)) for z in np.linspace(.40, -1.40, 73)]; rail = np.array(rail)
    A = []; C = []
    for y in np.linspace(.90, 1.36, 47):
        x = .6
        for _ in range(12): z = float(screen(x, y)[2]); x = float(flank(z, y)[0])
        A.append((x, y, z)); x = .6
        for _ in range(12): z = float(hatch(x, y)[2]); x = float(flank(z, y)[0])
        C.append((x, y, z))
    return rail, np.array(A), np.array(C)
RAIL, APIL, CPIL = _edges()
a_z = lambda y: np.interp(y, APIL[:, 1], APIL[:, 2]); c_z = lambda y: np.interp(y, CPIL[:, 1], CPIL[:, 2]); rail_y = lambda z: np.interp(z, RAIL[::-1, 2], RAIL[::-1, 1]); rail_x = lambda z: np.interp(z, RAIL[::-1, 2], RAIL[::-1, 0])
Y_A = _meet(lambda y: y, lambda y: float(rail_y(a_z(y))), 1.2, 1.36); Y_C = _meet(lambda y: y, lambda y: float(rail_y(c_z(y))), 1.2, 1.36); Z_A, Z_C = float(a_z(Y_A)), float(c_z(Y_C))
def screen_top(x): return _meet(lambda y: y, lambda y: float(roof(x, screen(x, y)[2])[1]), 1.15, 1.42)
def hatch_top(x): return _meet(lambda y: y, lambda y: float(roof(x, hatch(x, y)[2])[1]), 1.15, 1.42)
def pillar(line, glass, wg, ws, s=1):
    """Rounded strip between a pane in front (or behind) and the flank. First parameter: height; second: 0 at the pane, 1 on the flank."""
    def f(y, t):
        y, t = np.broadcast_arrays(np.asarray(y, float), np.asarray(t, float)); x, z = np.interp(y, line[:, 1], line[:, 0]), np.interp(y, line[:, 1], line[:, 2]); p, q, r = glass(x-wg, y), np.stack([x, y, z], -1), flank(z-s*ws, y); t = t[..., None]; return p*(1-t)**2+q*2*t*(1-t)+r*t*t
    return f

# ====================================================================================================================
# Outside
# ====================================================================================================================
UD0, UD1, UC, WR = U(.72), U(-.262), U(1.585), .580            # door front and back, end of the front mask, half the width of the tailgate (along the outline)
ring = lambda u, v, r, n=24, a0=0., a1=360.: [(u+r*math.cos(math.radians(a0+(a1-a0)*i/n)), v+r*math.sin(math.radians(a0+(a1-a0)*i/n))) for i in range(n+(a1-a0 < 360))]
box2 = lambda u0, v0, u1, v1: [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
FAR = False                                                     # the distant version: same outlines, far fewer points, nothing small
def lines(us, vs): return [[(u, v(u) if callable(v) else v) for u in us] for v in vs]
def waist(us): return lines(us, [lambda u: float(belt(u))-RS] + [(lambda u, k=k: top(u)-RS*PHI*(1-k)) for k in ((.5, 1) if FAR else (.33, .66, 1))])
def mask_top(u): return top(u)+.002+WING*float(soft((abs(u)-.62)/.2))
def arch_rows(z): return [] if FAR else [[p for p in ring(U(z), WHEEL_R, r, 15, 2, 178) if side(p[1])] for r in (.342, .404) for side in ((lambda v: v > .545), (lambda v: v < .47))]      # no points under the rubbing strip: light is kept per point, and there is none

def front():
    """Mask with grille, lamps and indicators, bonnet, and the bumper."""
    S = Skin(); st = .20 if FAR else .075; us = np.linspace(-UC, UC, 13 if FAR else 29); tops = [(u, mask_top(u)) for u in np.linspace(UC, -UC, 13 if FAR else 31)]; grille = rounded(box2(-.668, .556, .668, .752), .020, 3); ind = rounded(box2(.702, .590, .800, .732), .010, 2)
    cut(S, skirt, [(-UC, .27), (UC, .27)]+tops, PAINT, holes=[grille, ind, ind*(-1, 1), rounded(box2(-.30, .288, .30, .338), .012, 2)], rows=lines(us, [.35, .54] if FAR else [.35, .525, .58])+waist(us), step=st, depth=.020)
    sheet(S, skirt, np.linspace(-.70, .70, 9), [.50, .775], DARK, off=-.050); sheet(S, skirt, np.linspace(-.33, .33, 5), [.28, .345], DARK, off=-.030)
    for s in (1, -1): cut(S, skirt, ind*(s, 1), 'glass_amber', step=.03, gap=.0012, edge=.003, off=.0015, uv=lambda q, P, s=s: q-(.751*s, .661))
    top_line = [tuple(skirt(u, mask_top(u))[[0, 2]]) for u in np.linspace(-UC, UC, 13 if FAR else 35)]; sides = [tuple(skirt(u, mask_top(UC)-top(UC)+top(u))[[0, 2]]) for u in np.linspace(UC, U(.80), 7)[1:]]; rear = [(x, .880-.083*(x/.6)**2) for x in np.linspace(.655, -.655, 13)]
    grid = [[(x, z) for z in np.linspace(.80, 1.72, 7 if FAR else 15)] for x in ([-.6, -.3, 0, .3, .6] if FAR else [-.66, -.60, -.5, -.4, -.325, -.3075, -.29, -.15, 0, .15, .29, .3075, .325, .4, .5, .60, .66])]
    line = top_line+sides+rear+[(-x, z) for x, z in sides[::-1]]; cut(S, bonnet, line, PAINT, rows=grid, step=st*1.3, depth=.020, out=UP)
    if not FAR: jamb(S, bonnet, line, .034, -.018, DARK, out=UP)
    def bumper(u, v): u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)); e = soft((UB-np.abs(u))/.22); p = skirt(u, .44); q = skirt(np.abs(u), .44); n = np.stack([np.sign(u+1e-9)*np.interp(np.abs(u), PU, PN[:, 0]), 0*u, np.interp(np.abs(u), PU, PN[:, 1])], -1); o = (.022+.032*e)*(1-.40*np.abs((v-.437)/.073)**3.5); p = p+n*o[..., None]; p[..., 1] = v; return p
    UB = U(1.462); us = np.linspace(-UB, UB, 13 if FAR else 29); cut(S, bumper, rounded(box2(-UB, .364, UB, .508), .012, 2), BLACK, rows=lines(us, [.437] if FAR else [.385, .41, .437, .465, .49]), step=st, gap=0, edge=.007, depth=.05)
    return S, bumper, UB

def rear(bumper_front=None):
    """Tailgate in two halves, the panel under it, and the bumper."""
    S = Skin(); st = .20 if FAR else .085; ws = np.linspace(-WR, WR, 7 if FAR else 15); tt = lambda w: top(UM-abs(w))+.010
    cut(S, back, [(-WR, .512), (WR, .512)]+[(w, tt(w)) for w in np.linspace(WR, -WR, 7 if FAR else 15)], PAINT, rows=lines(ws, [.58, .68, .78, .85])+[[(w, top(UM-abs(w))-RS*PHI*k) for w in ws] for k in (1, .5, 0)], step=st, depth=.020)
    cut(S, back, [(-WR, .27), (WR, .27), (WR, .512), (-WR, .512)], PAINT, rows=lines(ws, [.35]), step=st)
    edge = lambda y: float(np.interp(y, CPIL[:, 1], CPIL[:, 0])); side = lambda d, y0, y1, n=7: [(edge(y)-d, y) for y in np.linspace(y0, y1, n)]; over = lambda d, x1, n=9: [(x, hatch_top(x)-d) for x in np.linspace(x1, -x1, n)]
    def line(d, y0, dt, r): e = side(d, y0, Y_C-dt-.004); x1 = e[-1][0]; o = over(dt, x1-.002); P = e+o[1:-1]+[(-x, y) for x, y in e[::-1]]; n = len(P); return rounded(P, [r if i in (0, n-1) else (r if i in (len(e)-1, len(e)+len(o)-2) else 0) for i in range(n)], 4)
    hole = line(.066, .968, .050, .045); cut(S, hatch, line(.030, .934, .004, .008), PAINT, holes=[hole], step=st, out=ASTERN, depth=.022, inner=None if FAR else (.021, GRAIN), rows=[[(x, y) for x in np.linspace(-.6, .6, 9)] for y in (.95,)])
    G = Skin(); cut(G, hatch, hole, 'glass_blue', edge=0, gap=.002, step=.10, out=ASTERN, off=-.004, rows=[[(x, y) for x in np.linspace(-.5, .5, 7)] for y in (1.05, 1.15, 1.25)], uv=lambda q, P: q+(20, 0))
    UB = UM-U(-1.470)
    def bumper(w, v): w, v = np.broadcast_arrays(np.asarray(w, float), np.asarray(v, float)); e = soft((UB-np.abs(w))/.22); a = UM-np.abs(w); p = back(w, .44); n = np.stack([-np.sign(w+1e-9)*np.interp(a, PU, PN[:, 0]), 0*w, np.interp(a, PU, PN[:, 1])], -1); o = (.022+.030*e)*(1-.40*np.abs((v-.437)/.073)**3.5); p = p+n*o[..., None]; p[..., 1] = v; return p
    ws = np.linspace(-UB, UB, 13 if FAR else 27); cut(S, bumper, rounded(box2(-UB, .364, UB, .508), .012, 2), BLACK, rows=lines(ws, [.437] if FAR else [.385, .41, .437, .465, .49]), step=st, gap=0, edge=.007, depth=.05)
    return S, G, hole, bumper

def side_panels():
    """Everything on the left that is there only twice: wing, quarter panel with its window, sill, both pillars, wheel arches."""
    S = Skin(); G = Skin(); st = .20 if FAR else .085; UA, UB_ = U(AXLE), U(-AXLE); n = 10 if FAR else 22
    us = np.linspace(UC, UD0, 7 if FAR else 13); arc = ring(UA, WHEEL_R, ARCH, n, 0, 180)                     # u grows towards the back
    cut(S, skirt, [(UC, .27)]+arc[::-1]+[(UD0, .27), (UD0, top(UD0)+.010)]+[(u, top(u)+(.002+WING if u < U(.80) else .010+WING*float(soft((U(.74)-u)/.05)))) for u in np.linspace(UD0-.004, UC, 13)], PAINT, rows=lines(us, [.64, .74])+([] if FAR else lines(np.linspace(UC, U(1.38), 4), [.525, .58]))+waist(us)+arch_rows(AXLE), step=st, depth=.018)
    uq = UM-WR; us = np.linspace(UD1, uq, 11 if FAR else 25); arc = ring(UB_, WHEEL_R, ARCH, n, 0, 180); hole = rounded(box2(UM-.744, .598, UM-.596, .812), .008, 2)
    cut(S, skirt, [(UD1, .262)]+arc[::-1]+[(uq, .27)]+[(u, top(u)+.010) for u in np.linspace(uq, UD1, 11 if FAR else 19)], PAINT, holes=[hole], rows=lines(us, [.35, .64, .822])+waist(us)+arch_rows(-AXLE), step=st, depth=.018)
    m = UM-.670
    for v0, v1, mat in ((.744, .811, 'glass_amber'), (.657, .742, 'glass_rose'), (.599, .655, 'glass_blue')): cut(S, skirt, rounded(box2(UM-.743, v0, UM-.597, v1), .003, 1), mat, step=.035, gap=.0006, edge=.0025, off=.003, uv=lambda q, P, c=(m, (v0+v1)/2): q-c, rows=lines(np.linspace(UM-.73, UM-.61, 7), [(v0+v1)/2]))
    cut(S, skirt, [(U(.800), .192), (U(-.800), .192), (U(-.802), .258), (U(.802), .258)], PAINT, step=.25, rows=lines(np.linspace(U(.79), U(-.79), 8), [.225]))
    # ---- window behind the door, and the broad pillar behind that
    lo = lambda z: float(_belt(z))+.002; hi = lambda z, d=.008: float(rail_y(z))-d; cz = lambda y, d: float(c_z(y))+d; ys = np.linspace(.94, 1.285, 7); yc = [(cz(y, .034), y) for y in ys]; zt = np.linspace(-.262, yc[-1][0]+.02, 8)
    line = [(-.262, lo(-.262))]+[(z, hi(z)) for z in zt]+yc[::-1]+[(cz(.930, .034), .930)]; y1 = [(cz(y, .175), y) for y in np.linspace(.955, 1.255, 6)]; pane = rounded([(-.302, .932), (-.302, hi(-.302, .048))]+[(z, hi(z, .048)) for z in np.linspace(-.5, y1[-1][0]+.06, 4)]+y1[::-1], [.018, .018, 0, 0, 0, 0, .045, 0, 0, 0, 0, .035], 4)
    g = [[(z, y) for z in np.linspace(-.27, -1.5, 9)] for y in (1.0, 1.1, 1.2, 1.28)]; cut(S, flank, line, PAINT, holes=[pane], rows=g, step=st, out=LEFT, depth=.024, inner=None if FAR else (.023, GRAIN)); cut(G, flank, pane, 'glass_clear', rows=g, edge=0, step=.10, out=LEFT, off=-.005, uv=lambda q, P: q+(10, 0))
    A, C = pillar(APIL, screen, .030, .034), pillar(CPIL, hatch, .030, .034, -1); t = np.linspace(0, 1, 4 if FAR else 8); y = np.linspace(.896, Y_A+.002, 5 if FAR else 9); sheet(S, A, y, t, PAINT, out=LEFT); y = np.linspace(.925, Y_C+.002, 5 if FAR else 9); sheet(S, C, y, t, PAINT, out=LEFT)
    for z, m in ((AXLE, 1), (-AXLE, 1)):                         # wheel arches: dark tunnels
        a = np.radians(np.linspace(-14, 194, 7 if FAR else 13)); f = lambda p, q, z=z: np.stack([(1-q)*(skirt(U(z-.1*0)-0*q, .5)[..., 0]-.014)+q*.43, WHEEL_R+(ARCH-.002)*np.sin(p), z+(ARCH-.002)*np.cos(p)], -1); sheet(S, f, a, [0, 1], DARK, out=lambda P, z=z: (0, WHEEL_R, z)-P+(0., 0, 0))
        k = [(.43, WHEEL_R+ARCH*math.sin(p), z+ARCH*math.cos(p)) for p in a]; S.add([(.43, WHEEL_R, z)]+k, [(1, 0, 0)]*(len(k)+1), [(0, 0)]*(len(k)+1), [(0, i+1, i+2) for i in range(len(k)-1)], DARK)
    return S, G, pane

def door_skin():
    """Driver's door, drawn on the left: outer panel, window frame, glass."""
    S = Skin(); G = Skin(); st = .22 if FAR else .09; us = np.linspace(UD0, UD1, 5 if FAR else 10)
    cut(S, skirt, rounded([(UD0, .262), (UD1, .262)]+[(u, top(u)+.010) for u in np.linspace(UD1, UD0, 9)], [.030, .030]+[0]*9, 4), PAINT, rows=lines(us, [.35, .45, .57, .68, .735, .757])+waist(us), step=st, depth=.020)
    lo = lambda z: float(_belt(z))+.002; hi = lambda z, d=.008: float(rail_y(z))-d; az = lambda y, d: float(a_z(y))-d; ys = np.linspace(.908, 1.290, 7); ya = [(az(y, .036), y) for y in ys]; zt = np.linspace(ya[-1][0]-.03, -.262, 6)
    line = [(-.262, lo(-.262))]+[(z, hi(z)) for z in zt[::-1]]+ya[::-1]; y1 = [(az(y, .070), y) for y in np.linspace(.926, 1.262, 6)]; pane = rounded([(-.226, .932), (-.226, hi(-.226, .040))]+[(z, hi(z, .040)) for z in np.linspace(-.1, y1[-1][0]-.05, 3)]+y1[::-1], [.012, .018, 0, 0, 0, .030, 0, 0, 0, 0, .012], 4)
    g = [[(z, y) for z in np.linspace(.66, -.25, 7)] for y in (1.0, 1.1, 1.2, 1.28)]; cut(S, flank, line, PAINT, holes=[pane], rows=g, step=st, out=LEFT, depth=.026, inner=None if FAR else (.024, BLACK)); cut(G, flank, pane, 'glass_clear', rows=g, edge=0, step=.10, out=LEFT, off=-.005, uv=lambda q, P: q+(10, 0)); return S, G, pane, line

def roof_skin():
    S = Skin(); xa, xc = float(rail_x(Z_A)), float(rail_x(Z_C)); fr = [(x, float(screen(x, screen_top(x))[2])-.002) for x in np.linspace(-xa+.006, xa-.006, 9 if FAR else 17)]; re = [(x, float(hatch(x, hatch_top(x))[2])+.002) for x in np.linspace(xc-.006, -xc+.006, 9 if FAR else 17)]; sd = [(float(rail_x(z))-.005, z) for z in np.linspace(Z_A-.03, Z_C+.03, 7)]
    line = fr+sd+re+[(-x, z) for x, z in sd[::-1]]; cut(S, roof, line, PAINT, gap=.0005, rows=[[(x, z) for z in np.linspace(.3, -1.3, 5 if FAR else 11)] for x in np.linspace(-.56, .56, 7 if FAR else 13)], step=.2 if FAR else .09, out=UP, depth=.022); return S
def screen_line(d=.030, dt=.012, r=.040):
    ys = np.linspace(.911, Y_A-dt-.004, 8); e = [(float(np.interp(y, APIL[:, 1], APIL[:, 0]))-d, y) for y in ys]; x1 = e[-1][0]; o = [(x, screen_top(x)-dt) for x in np.linspace(x1-.002, -x1+.002, 9)]; b = [(x, .911+.012*(1-(x/.66)**2)) for x in np.linspace(-.6, .6, 7)]
    P = b+e+o[1:-1]+[(-x, y) for x, y in e[::-1]]; n = len(P); k = len(b); c = {k, k+len(e)-1, k+len(e)+len(o)-3+1, n-1}; return rounded(P, [r if i in c else 0 for i in range(n)], 4)

def seal(f, line, r=.0065, mat=SEAL, out=OUT, off=0., seg=5, step=.09):
    l = dense(ccw(np.asarray(line)), step); P = f(l[:, 0], l[:, 1])+normals(f, l, out)*off; return rope(list(P), r, mat, seg, closed=True)
def along(f, pts, r, mat=SEAL, off=0., out=OUT, seg=5, flat=1.): q = np.asarray(pts, float); return rope(list(f(q[:, 0], q[:, 1])+normals(f, q, out)*off), r, mat, seg, flat)

# ====================================================================================================================
# Small things, in the car's frame
# ====================================================================================================================
def block(w, h, d, loc, mat, bev=.003, seg=1, **turn): return xf(K.box((w, d, h), (0, 0, 0), mat, bev, seg), loc, **turn)
def pad(w, h, d, loc, mat, n=4, puff=.0, e=5., **turn):
    """Upholstery: a box that somebody has sat on, w x h x d, swollen on its upper side by `puff`."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2.0); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=n-1, use_grid_fill=True)
    for v in bm.verts:
        x, y, z = v.co; k = (abs(x)**e+abs(y)**e+abs(z)**e)**(-1/e); v.co = Vector((x*k*w/2, y*k*d/2, z*k*h/2+(puff*(1-x*x)*(1-y*y) if z > .99 else 0)))
    o = K._from_bm(bm, 'pad', mat, sharp=180); K.uv_box(o); return xf(o, loc, **turn)
def face(w, h, loc, name, lit=False, part=None, **turn):
    """A piece of the car's artwork, w x h, which looks back at the driver before it is turned."""
    x, y, a, b = ART[name] if part is None else part; o = K.from_data([(-w/2, 0, -h/2), (w/2, 0, -h/2), (w/2, 0, h/2), (-w/2, 0, h/2)], [[0, 3, 2, 1]], 'decal_emit' if lit else 'decal', [[((x+a)/ART_W, 1-(y+b)/ART_H), ((x+a)/ART_W, 1-y/ART_H), (x/ART_W, 1-y/ART_H), (x/ART_W, 1-(y+b)/ART_H)]], smooth=False); return xf(o, loc, **turn)
def turned(profile, loc, mat, seg=16, **turn):
    """Lathe whose axis points back at the driver: [(radius, towards the driver), ...]."""
    return xf(K.lathe(profile, mat, seg, rot=(90, 0, 0)), loc, **turn)
def bar(a, b, r, mat, seg=6): return K.tube([T(a), T(b)], r, mat, seg)
def other_side(o): return K.xform(o, scale=(-1, 1, 1))
def strap(pts, w, mat, across): 
    """Webbing along points, w wide in the direction `across`."""
    a = np.array(across, float)*w/2; V = [T(np.array(p)+s*a) for p in pts for s in (-1, 1)]; F = [[2*i, 2*i+1, 2*i+3, 2*i+2] for i in range(len(pts)-1)]; L = [0]; 
    for p, q in zip(pts, pts[1:]): L.append(L[-1]+math.dist(p, q))
    uv = [[(0, L[i]), (w, L[i]), (w, L[i+1]), (0, L[i+1])] for i in range(len(pts)-1)]; o = K.from_data(V, F, mat, uv, 'strap'); return K.join([o, _back(o)])
def _back(o): c = K.copy(o); c.data.flip_normals(); return c
def slats(w, h, n, loc, mat=BLACK, **turn):
    """Air vent: a frame, black behind it, and blades that point a little upwards."""
    P = [K.box((w-.006, .002, h-.006), (0, .012, 0), DARK)]+[K.box((w-.008, .012, .0016), (0, .004, -h/2+h*(i+.8)/(n+.6)), mat, rot=(28, 0, 0)) for i in range(n)]+[K.box((.003, .012, h-.008), (0, .008, 0), mat)]
    r = lambda d, y: [(a, y, b) for a, b in K.rrect(w+2*d, h+2*d, .006, 2)]; P.append(loft([r(.004, .012), r(.004, -.003), r(.002, -.005), r(-.003, -.004), r(-.005, .010)], mat, 50, cap0=False, cap1=False)); return xf(K.join(P), loc, **turn)

# ====================================================================================================================
# Inside
# ====================================================================================================================
FX = [(.84, .896), (.66, .891), (.535, .884), (.512, .877), (.5015, .864), (.4985, .852), (.472, .706), (.474, .690), (.486, .676), (.60, .640), (.74, .610)]         # the dashboard in profile: z, y
FASCIA = math.degrees(math.atan2(.4985-.472, .852-.706))        # how far its front leans back
on_fascia = lambda y, d=0.: (y, .472+(y-.706)/(.852-.706)*(.4985-.472)-d)
def dashboard():
    S = Skin(); P = np.array(FX); t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    def f(x, s): x, s = np.broadcast_arrays(np.asarray(x, float), np.asarray(s, float)); z = np.interp(s, t, P[:, 0]); y = np.interp(s, t, P[:, 1]); b = np.clip((z-.53)/.3, 0, 1); return np.stack([x, y-.010*(x/.7)**4, z-b*.090*(x/.66)**2], -1)
    st = np.unique(np.concatenate([t, (t[:-1]+t[1:])[2:5]/2])); o = lambda P: P-np.array([0, .76, .66]); s0, s1 = float(np.interp(-.625, -P[:3, 0], t[:3])), t[5]+(t[6]-t[5])*(.852-.775)/(.852-.706)
    for xs, q in (([-.700, -.6, -.495], st), ([-.185, 0, .3, .45, .6, .700], st), ([-.495, -.34, -.185], [t[0], t[1], s0]), ([-.495, -.34, -.185], [s1]+[k for k in st if k > s1])): sheet(S, f, xs, q, GRAIN, out=o)          # the instruments stand in the gap
    out = [S.mesh('dash')]
    # ---- binnacle: a hood, a dark pocket, and four dials that look at the driver
    R = lambda w, h, z, y=.838, r=.022, lean=0.: [T((-.34-a, y+b, z+lean*b)) for a, b in K.rrect(w, h, r, 4)]
    out.append(loft([R(.318, .128, .640, .830), R(.334, .148, .560), R(.338, .152, .490, r=.026, lean=.10), R(.334, .148, .480, r=.025, lean=.10), R(.322, .136, .478, r=.020, lean=.10), R(.314, .128, .490, r=.016, lean=.10), R(.306, .120, .5695, .828, r=.012, lean=.364)], GRAIN, 60, cap0=False))
    K.set_mat(out[-1], BLACK, [max(range(len(out[-1].data.polygons)), key=lambda i: len(out[-1].data.polygons[i].vertices))]); q = DIALS['tilt']
    for n in ('speed', 'rev', 'fuel', 'temp', 'clock'): r = DIALS['r'] if n in ('speed', 'rev') else DIALS['small']; x, y, z = DIALS[n]; out += [face(2*r, 2*r, (x, y, z), n, True, rx=q)]+([turned([(r+.0012, -.002), (r+.0032, .0030), (r+.0012, .0045), (r-.0010, .0012)], (x, y, z), BLACK, 28, rx=q)] if r > .03 else [])
    out.append(face(.118, .0125, (-.340, .7705, .5420), 'tell', True, rx=q))
    # ---- middle: vents, heater, radio; outer vents; glove box
    lean = FASCIA; g = lambda x, y, d=.0: (x, *on_fascia(y, d)); out += [slats(.088, .034, 5, g(x, .836), rx=lean) for x in (-.048, .048)]+[slats(.094, .046, 6, g(x, .822), rx=lean) for x in (-.606, .606)]
    out += [block(.196, .034, .008, g(0, .789), BLACK, .003, rx=lean), face(.184, .0300, g(0, .789, .0050), 'heater', True, rx=lean)]+[pad(.009, .016, .020, g(x, y, .010), 'plastic_grey', 2, rx=lean) for x, y in ((-.052, .7945), (.030, .7840))]
    out += [block(.192, .060, .016, g(0, .738), BLACK, .004, 2, rx=lean), face(.180, .0506, g(0, .738, .0088), 'radio', True, rx=lean)]+[turned([(.0095, 0), (.0092, .012), (.0080, .0135), (0, .0135)], g(x, .7335, .008), 'plastic_black', 12, rx=lean) for x in (-.0790, .0790)]
    out += [block(.360, .118, .014, g(.375, .768), GRAIN, .006, 2, rx=lean), block(.056, .016, .008, g(.375, .810, .009), BLACK, .003, rx=lean), block(.150, .0022, .002, g(.375, .7125, .0074), DARK, 0, rx=lean)]
    out += [block(.021, .021, .006, g(x, .795, .002), BLACK, .002, rx=lean) for x in (.135, .162)]      # two switches: one for the rear window, one for nothing
    return out

def column():
    """Shroud, stalks, the lock with the key in it, and the tag that says whose car this may be."""
    P = []; a = math.radians(WHEEL_TILT); at = lambda s, x=0., up=0.: (WHEEL_AT[0]+x, WHEEL_AT[1]-math.sin(a)*s+math.cos(a)*up, WHEEL_AT[2]+math.cos(a)*s+math.sin(a)*up); R = lambda s, w, h, r=.018: [T(at(s, p, q-.006)) for p, q in K.rrect(w, h, r, 3)][::-1]
    P.append(loft([R(.235, .120, .104), R(.090, .104, .090), R(.050, .086, .076), R(.040, .074, .066)], BLACK, 50, cap0=False)); P += [K.tube([T(at(.072, .040*s, .012)), T(at(.066, .100*s, .018)), T(at(.050, .172*s, .030))], .0048, BLACK, 7) for s in (1, -1)]+[pad(.030, .012, .016, at(.049, .184*s, .031), BLACK, 2) for s in (1, -1)]
    k = at(.118, -.060, .0); P += [xf(K.lathe([(.0125, 0), (.0125, .008), (.010, .0095), (.0055, .0095)], 'steel', 14), k, rz=90), block(.030, .020, .0024, (k[0]-.021, k[1], k[2]), 'steel', .0008), bar((k[0]-.030, k[1]-.006, k[2]), (k[0]-.034, k[1]-.040, k[2]-.004), .0011, 'steel', 5)]
    x, y, a_, b_ = ART['tag']; P += [face(.046, .0862, (k[0]-.035, k[1]-.083, k[2]-.006), 'tag', ry=9, rz=4), xf(_back(face(.046, .0862, (0, 0, 0), 'tag')), (k[0]-.035, k[1]-.083, k[2]-.0055), ry=9, rz=4)]; return P

def seat(x):
    """Front seat: tweed where one sits, vinyl around it, a head rest on two rods."""
    P = [pad(.335, .115, .500, (x, .392, -.150), TWEED, 4, .022, 7, rx=-7)]+[pad(.082, .135, .520, (x+s*.196, .395, -.150), VINYL, 3, .012, 4, rx=-7) for s in (-1, 1)]+[pad(.460, .100, .100, (x, .395, .110), VINYL, 3, .01, 3.2, rx=-7)]
    P += [pad(.330, .570, .105, (x, .690, -.462), TWEED, 3, 0, 7, rx=-17)]+[pad(.084, .590, .135, (x+s*.192, .685, -.452), VINYL, 3, 0, 4, rx=-17) for s in (-1, 1)]+[pad(.440, .090, .115, (x, .955, -.548), VINYL, 3, 0, 3.2, rx=-17), pad(.440, .600, .050, (x, .680, -.508), VINYL, 2, 0, 9, rx=-17)]
    P += [bar((x+s*.055, .965, -.552), (x+s*.055, 1.080, -.588), .0055, 'steel', 6) for s in (-1, 1)]+[pad(.255, .150, .085, (x, 1.100, -.588), VINYL, 3, 0, 4, rx=-14), pad(.190, .100, .020, (x, 1.101, -.548), TWEED, 2, 0, 5, rx=-14)]
    P += [block(.44, .09, .44, (x, .290, -.16), DARK, .004)]; return P

def cabin():
    """Everything one sits in."""
    S = Skin(); P = []; V = lambda q, P: np.stack([P[:, 0]+P[:, 1], P[:, 2]], 1); floor = lambda x, t: np.stack([x, np.interp(t, [0, 1.9, 2.15, 2.5], [.232, .232, .40, .88]), np.interp(t, [0, 1.9, 2.15, 2.5], [-1.30, .60, .785, .800])], -1)
    sheet(S, floor, [-.70, -.35, 0, .35, .70], [0, .5, 1.1, 1.9, 2.15, 2.5], CARPET, out=lambda P: np.array([0, .8, -.3])-P, uv=V); tunnel = lambda z, a: np.stack([-.105*np.cos(a)*(1+.25*soft(1-np.sin(a))), .225+.120*np.sin(a)**.7*np.interp(z, [-.9, 0, .8], [.5, 1, 1.25]), z], -1); sheet(S, tunnel, [-.72, -.1, .35, .78], np.radians(np.linspace(1, 179, 9)), CARPET, out=lambda P: P-P*(0, 0, 1)-np.array([0, .2, 0]), uv=V)
    for s in (1, -1):
        wall = lambda z, y, s=s: np.stack([s*(.668-.03*np.clip((-z-.9)/.5, 0, 1)+0*y), y, z], -1); inw = lambda P, s=s: np.broadcast_to(np.array((-s, 0., 0)), P.shape); sheet(S, wall, [-.222, -.6, -1.0, -1.33], [.23, .60, .893], GRAIN, out=inw); sheet(S, wall, [-.262, .2, .715], [.23, .322], GRAIN, out=inw); sheet(S, wall, [.640, .80], [.23, .6, .885], BLACK, out=inw)
        sill = lambda z, x, s=s: np.stack([s*x, .322+0*z, z], -1); sheet(S, sill, [-.27, .72], [.668, .735], BLACK, out=UP); ledge = lambda z, x, s=s: np.stack([s*x, .893+.012*soft((.70-x)/.06)*0, z], -1); sheet(S, ledge, [-.222, -.8, -1.52], [.62, .735], GRAIN, out=UP)
    for name, line, glass, w, m in (('A', APIL, screen, .034, 1), ('C', CPIL, hatch, .034, -1)):
        f = pillar(line, glass, .036, .040, m); y = np.linspace(.90, 1.315, 6)
        for s in (1, -1): sheet(S, (lambda a, b, f=f, s=s: f(a, b)*(s, 1, 1)), y, np.linspace(0, 1, 5), BLACK if name == 'A' else GRAIN, out=(lambda P, s=s: P-np.array([0, 1.1, -.3])), flip=True, off=.020)
    lin = lambda x, z: roof(x, z)-np.array([0., .030, 0])-np.stack([0*x, .014*np.abs(x/.6)**9, 0*x], -1); xs = np.array([-.597, -.57, -.45, -.25, 0, .25, .45, .57, .597]); sheet(S, lin, xs, [.305, .15, -.2, -.6, -1.0, -1.265], HEAD, out=lambda P: -np.broadcast_to(np.array((0, 1., 0)), P.shape)); P.append(S.mesh('tub')); P += dashboard()+column()+seat(.34)+seat(-.34)
    # ---- rear bench, shelf behind it
    P += [pad(1.10, .130, .470, (0, .375, -.960), TWEED, 4, .012, 8, rx=-8), pad(1.12, .080, .090, (0, .385, -.735), VINYL, 3, 0, 3.5), pad(1.10, .520, .110, (0, .655, -1.245), TWEED, 3, 0, 8, rx=-15), pad(1.16, .085, .125, (0, .885, -1.305), VINYL, 3, 0, 3.5, rx=-15)]+[pad(.045, .50, .120, (s*.545, .655, -1.240), VINYL, 2, 0, 4, rx=-15) for s in (-1, 1)]
    P += [block(.012, .47, .004, (0, .655, -1.1865), VINYL, .0015, rx=-15), block(1.27, .016, .300, (0, .900, -1.445), CARPET, .006)]+[pad(.10, .36, .50, (s*.60, .42, -1.10), VINYL, 3, 0, 5) for s in (-1, 1)]
    # ---- levers
    P += [xf(K.lathe([(.062, 0), (.058, .010), (.050, .014), (.046, .026), (.036, .032), (.033, .044), (.024, .050), (.021, .062), (.012, .068)], VINYL, 14), (.0, .345, .245)), bar((0, .40, .245), (0, .590, .205), .0055, 'steel', 8), pad(.046, .050, .046, (0, .604, .202), BLACK, 4, 0, 2.3), face(.020, .020, (0, .6302, .1985), 'boss', rx=86)]
    P += [block(.030, .030, .060, (0, .352, -.115), BLACK, .006), bar((0, .360, -.13), (0, .415, .065), .0085, 'steel', 8), K.tube([T((0, .400, .010)), T((0, .433, .120))], .0135, BLACK, 9), turned([(.0065, 0), (.0065, .010), (0, .012)], (0, .434, .124), 'plastic_grey', 8, rx=-164)]
    P += [pad(.052, .070, .010, (x, .375, .655), SEAL, 2, rx=-28) for x in (-.245, -.335)]+[pad(.040, .110, .012, (-.440, .355, .660), SEAL, 2, rx=-30)]+[bar((x, .38, .665), (x, .60, .720), .006, 'steel_dark', 5) for x in (-.245, -.335, -.440)]
    # ---- belts: over the front seats and on the pillars
    for s in (1, -1):
        P += [strap([(s*.640, 1.165, -.315), (s*.632, .80, -.335), (s*.640, .34, -.330)], .046, 'fabric_black', (0, 0, 1)), strap([(s*.640, 1.168, -.318), (s*.606, 1.060, -.500), (s*.565, .97, -.500)], .046, 'fabric_black', (.2*s, .3, .9)), block(.016, .050, .034, (s*.648, 1.172, -.315), BLACK, .004), block(.030, .080, .034, (s*.100, .435, -.330), BLACK, .005, rx=8), block(.018, .003, .020, (s*.100, .4755, -.3245), 'plastic_red', .001, rx=8)]
    # ---- above one's head
    P += [pad(.380, .015, .145, (s*.315, 1.3205, .190), HEAD, 4, 0, 9, rx=4.5) for s in (1, -1)]+[bar((s*.53, 1.3175, .262), (s*.30, 1.3215, .264), .0035, BLACK, 5) for s in (1, -1)]+[block(.088, .012, .044, (0, 1.341, -.20), 'plastic_white', .004)]
    m = (0, 1.243, .262); P += [pad(.226, .068, .026, (m[0], m[1], m[2]+.008), BLACK, 4, 0, 5, ry=20.4, rx=-9), xf(K.from_data([T((-.106+.212*i/6, -.027+.054*j, -.0065-.0*abs(i-3))) for j in (0, 1) for i in range(7)], [[i, 7+i, 8+i, i+1] for i in range(6)], 'screen_black', smooth=False), m, ry=20.4, rx=-9), bar((0, 1.262, .276), (0, 1.318, .300), .007, BLACK, 7)]
    # a little conifer on a thread, which has smelled of nothing since 1984
    c = [(0, .046)]+[q for i in range(4) for q in ((.010+.0065*i, .026-.018*i), (.0045+.005*i, .024-.018*i))]+[(.006, -.046), (.006, -.056)]; c = c+[(-x, y) for x, y in c[:0:-1]]; P += [xf(K.extrude(c, .0022, 'leaf', rot=(90, 0, 0)), (.006, 1.128, .250), ry=24), bar((.006, 1.173, .250), (.002, 1.214, .252), .0006, 'paper', 4)]; return P

# ====================================================================================================================
# What is screwed, glued and plugged on
# ====================================================================================================================
def lamp(x, v=.655, r=.083):
    """Headlamp: a black ring, and a domed lens whose ribs and mirror are drawn by the engine."""
    z = float(skirt(UX(x), v)[2]); a = [(r*math.sin(t), .016*math.cos(t)) for t in np.linspace(math.pi/2, 0, 5)]; lens = K.lathe([(p, q) for p, q in a], 'glass_clear', 28, rot=(90, 0, 0)); l = lens.data.uv_layers.active.data
    for c in lens.data.loops: l[c.index].uv = lens.data.vertices[c.vertex_index].co.xz
    rim = K.lathe([(r+.022, -.030), (r+.017, .002), (r+.011, .009), (r+.004, .010), (r-.001, .004), (r-.001, -.01)], BLACK, 32, rot=(90, 0, 0)); return [xf(o, (x, v, z-.012)) for o in (lens, rim)]
def outside_trim():
    P = []; us = np.linspace(-.452, .452, 13)
    for v in np.linspace(.585, .727, 6): P.append(K.sweep([(.0035, .0), (.0035, .022), (-.0035, .022), (-.0045, .0)], [T(skirt(u, v)-np.array([0, 0, .012])) for u in us], BLACK, sharp=40))
    P += lamp(.53)+lamp(-.53)+[block(.112, .034, .004, (0, .656, 1.7435), BLACK, .0015), xf(face(.104, .026, (0, 0, 0), 'name'), (0, .656, 1.7462), ry=180)]
    fx, rz = float(skirt(0, .44)[2])+.055, float(back(0, .44)[2])-.053; P += [block(.500, .104, .005, (0, .438, fx+.001), BLACK, .002), xf(face(.490, .0955, (0, 0, 0), 'front'), (0, .438, fx+.0042), ry=180), block(.500, .104, .005, (0, .652, float(back(0, .652)[2])-.002), BLACK, .002), face(.490, .0955, (0, .652, float(back(0, .652)[2])-.0052), 'rear')]
    P += [face(.118, .0295, tuple(back(-.43, .80)-np.array([0, 0, .0018])), 'name_rear', rx=-2, ry=-1.5), face(.056, .014, tuple(back(.46, .80)-np.array([0, 0, .0018])), 'name', rx=-2, ry=1.5)]+[block(.13, .020, .016, (0, .728, float(back(0, .728)[2])-.006), BLACK, .005), turned([(.013, 0), (.013, .004), (.009, .006), (0, .006)], (0, .775, float(back(0, .775)[2])), 'steel', 14)]
    P += [block(.05, .016, .020, (x, .508, float(back(0, .5)[2])-.022), BLACK, .003) for x in (-.20, .20)]                                          # lamps of the number plate
    # ---- rubber: around the panes, along the waist, the strip at the height of other people's doors
    P += [seal(screen, screen_line(), .0115, out=AHEAD, seg=6, step=.12), seal(screen, screen_line(), .010, out=AHEAD, off=-.012, mat=BLACK, seg=4, step=.14), rope([tuple(hatch(x, .9365)+np.array([0, -.002, -.0025])) for x in np.linspace(-.655, .655, 15)], .0065, BLACK, 6, .5)]
    for s in (1, -1):
        flip = lambda o, s=s: o if s > 0 else other_side(o); z0, z1 = Z_A, Z_C
        gut = [(x, y, z) for x, y, z in APIL if .912 < y < Y_A-.02][::6]+[(float(rail_x(z)), float(rail_y(z)), z) for z in np.linspace(z0-.03, z1+.03, 12)]+[(x, y, z) for x, y, z in CPIL if .95 < y < Y_C-.02][::-1][::6]; P.append(rope([(s*(x+.0025), y+.002, z) for x, y, z in gut], .0075, PAINT, 6))
        for a, b in ((.735, .872), (-.276, -.872)): S = Skin(); cut(S, skirt, rounded(box2(U(a), .492, U(b), .524), .004, 1), BLACK, off=.0075, edge=.005, depth=.012, step=.16); P.append((S if s > 0 else S.mirrored()).mesh())
        P += [block(.150, .150, .005, (s*.655, .185, z-.352), SEAL, .0015, rx=-4) for z in (AXLE, -AXLE)]
    P += [xf(K.lathe([(.0035, 0), (.0030, .09), (.0016, .10), (.0012, .44), (.0022, .441), (.0022, .446), (0, .447)], 'steel_dark', 6), (.690, .905, .93), rx=-28), xf(K.lathe([(.012, -.01), (.011, .004), (.005, .009), (0, .009)], BLACK, 10), (.690, .900, .93))]
    # ---- wipers, parked; cowl; petrol cap; exhaust; floor
    def wiper(px, w):
        q = lambda x, d: tuple(screen(x, .930+.010*(1-(x/.66)**2))+np.array([0, .6, .75])*d); a = (px, .906, float(screen(px, .906)[2])+.022); m = q(px-w*.55, .020)
        return [xf(K.lathe([(.012, -.01), (.012, .008), (.007, .012), (0, .012)], BLACK, 10), a, rx=40), K.tube([T(a), T((a[0]-.05, a[1]+.014, a[2]-.004)), T(m)], .0042, BLACK, 5), K.sweep([(.004, -.002), (.004, .002), (-.005, .001), (-.005, -.001)], [T(q(x, .0065)) for x in np.linspace(px-.05, px-w, 6)], SEAL), K.tube([T(q(px-.12, .012)), T(q(px-w*.55, .021)), T(q(px-w+.06, .012))], .0026, BLACK, 4)]
    P += wiper(-.085, .46)+wiper(.480, .46); S = Skin(); cowl = lambda x, t: np.stack([x, .899+.003*t-.012*(x/.66)**2, .895-.083*(x/.6)**2-t*.085], -1); sheet(S, cowl, np.linspace(-.67, .67, 11), [0, .5, 1], BLACK, out=UP)
    c = ring(U(-1.375), .742, .054, 20); cut(S, skirt, c, BLACK, off=.0035, edge=.004, step=.1, rows=[[(U(-1.375), .742)]]); cut(S, skirt, rounded(box2(U(-1.375)-.030, .735, U(-1.375)+.030, .749), .004, 2), BLACK, off=.012, edge=.003, step=.1)
    under = lambda x, z: np.stack([x, .198+.074*soft((np.abs(z)-.80)/.3), z], -1); sheet(S, under, [-.70, -.42, .42, .70], [-1.58, -1.3, -1.1, -.80, .80, 1.1, 1.3, 1.64], DARK, out=lambda P: -UP(P)); P.append(S.mesh()); P += [bar((-.42, .215, -1.45), (-.42, .205, -1.70), .019, 'steel_dark', 10)]
    # ---- stickers: the prize, and the tax disc that runs out at 3:14
    P += [xf(face(.235, .235, (0, 0, 0), 'rosette'), tuple(hatch(.30, 1.085)+np.array([0, -.004, .009])), rx=38), xf(K.copy(face(.070, .070, (0, 0, 0), 'disc')), tuple(screen(.505, 1.005)-np.array([0, .004, .012])), ry=180-16, rx=0)]; return P

def door_things():
    """What belongs to a door, drawn on the left: card with arm rest and winder, handles, mirror, seals."""
    S = Skin(); card = lambda z, y: np.stack([skirt([U(q) for q in np.ravel(z)], np.ravel(y)).reshape(np.shape(z)+(3,))[..., 0]-.060, y, z], -1); inw = lambda P: np.broadcast_to(np.array((-1., 0, 0)), P.shape); zs = np.linspace(.700, -.245, 7); sheet(S, card, zs, [.285, .42, .58, .74, .886], GRAIN, out=inw)
    cut(S, card, rounded(box2(-.205, .455, .635, .715), .020, 3), TWEED, out=inw, off=.004, edge=.004, depth=.006, step=.15, gap=0); cut(S, card, rounded(box2(.120, .315, .635, .420), .018, 3), GRAIN, out=inw, off=.030, edge=.008, depth=.034, step=.15, gap=0)
    for z, d in ((-.2500, -1), (.7080, 1)):                       # its narrow sides, which one sees while it stands open
        shut = lambda y, t, z=z: np.stack([card(0*y+z, y)[..., 0]*(1-t)+t*(card(0*y+z, y)[..., 0]+.047), y, 0*y+z], -1); sheet(S, shut, [.280, .5, .7, .885], [0, 1], PAINT, out=lambda P, d=d: np.broadcast_to(np.array((0, 0, float(d))), P.shape))
    under = lambda z, t: np.stack([card(z, 0*z+.285)[..., 0]+.047*t, 0*z+.284, z], -1); sheet(S, under, zs, [0, 1], PAINT, out=lambda P: -UP(P))
    ledge = lambda z, t: np.stack([.645+.075*t, .889+.004*t, z], -1); sheet(S, ledge, zs, [0, 1], GRAIN, out=UP); P = [S.mesh('card')]; wx = float(skirt(U(.33), .55)[0])-.066
    P += [pad(.052, .050, .330, (wx-.016, .612, .085), VINYL, 3, 0, 4)]+[xf(K.lathe([(.026, 0), (.025, .006), (.012, .010), (.011, .022), (0, .022)], BLACK, 14, rot=(0, -90, 0)), (wx, .520, .440)), K.tube([T((wx-.020, .520, .440)), T((wx-.026, .475, .405)), T((wx-.026, .444, .380))], .0055, BLACK, 6), xf(K.lathe([(.011, 0), (.012, .012), (.009, .026), (0, .028)], BLACK, 10, rot=(0, -90, 0)), (wx-.024, .444, .380))]
    P += [block(.006, .034, .090, (wx-.001, .690, .500), BLACK, .003), block(.010, .012, .066, (wx-.010, .690, .495), 'steel_dark', .003), block(.004, .100, .100, (wx+.004, .370, .560), DARK, .002)]
    z, y = -.155, .792; x = float(skirt(U(z), y)[0]); P += [block(.004, .038, .128, (x-.0005, y, z), DARK, .0018), block(.014, .024, .112, (x+.008, y+.005, z), BLACK, .005, 2), xf(K.lathe([(.0095, 0), (.0095, .004), (.0045, .005), (0, .005)], 'steel', 12, rot=(0, 90, 0)), (x-.001, y-.040, z-.02))]
    R = [[T((x_, .972+b, .575+a)) for a, b in K.rrect(w, h, .018, 3)] for x_, w, h in ((.752, .040, .070), (.768, .074, .088), (.850, .080, .092), (.876, .066, .078), (.884, .040, .050))]; o = loft(R, BLACK, 60); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); P.append(o)
    P += [pad(.060, .030, .060, (.728, .948, .585), BLACK, 3, 0, 4), xf(K.quad(.098, .070, mat='screen_black'), (.821, .972, .5335), rx=-4.8, ry=180+15)]; P[-1] = K.join([P[-1], block(.108, .082, .008, (.821, .972, .548), BLACK, .003, ry=8)])
    S = Skin(); cut(S, skirt, rounded(box2(UD0+.014, .492, UD1-.014, .524), .004, 1), BLACK, off=.0075, edge=.005, depth=.012, step=.16); P.append(S.mesh()); return P
def door_parts(far=False):
    """(outer panel, everything else, glass) of a door on the left."""
    S, G, pane, line = door_skin(); w = [(z, float(_belt(z))+.004) for z in np.linspace(.690, -.255, 9)]; return S, [] if far else door_things()+[seal(flank, pane, .006, out=LEFT, step=.13), along(flank, w, .0065, BLACK, .004, LEFT, flat=.8)], G

def _body(far):
    global FAR; FAR = far
    try:
        S = Skin(); G = Skin(); f, *_ = front(); S += f; r, g, hole, _b = rear(); S += r; G += g; q, gs, pane = side_panels(); m = q.mirrored(); S += q; S += m; G += gs; gm = gs.mirrored(); G += gm; S += roof_skin(); d, things, dg = door_parts(far); S += d; G += dg
        cut(G, screen, screen_line(), 'glass_clear', edge=0, gap=.002, step=.10, out=AHEAD, rows=[[(x, y) for x in np.linspace(-.6, .6, 9)] for y in (1.0, 1.1, 1.2, 1.28)], off=-.002)
        if far: dm = d.mirrored(); S += dm; return S, [], G
        for s in (1, -1):                                       # rebates in which the doors close
            J = Skin(); us = np.linspace(UD0, UD1, 9); jamb(J, skirt, [(UD0, .262), (UD1, .262)]+[(u, top(u)) for u in us[::-1]], .055, -.021, PAINT, step=.2); S += J if s > 0 else J.mirrored()
        P = things+outside_trim()
        for s in (1, -1): o = seal(flank, pane, .0065, out=LEFT, step=.13); w = along(flank, [(z, float(_belt(z))+.004) for z in np.linspace(-.27, -1.50, 9)], .0065, BLACK, .004, LEFT, flat=.8); P += [o, w] if s > 0 else [other_side(o), other_side(w)]
        P.append(seal(hatch, hole, .0085, out=ASTERN, step=.12)); return S, P, G
    finally: FAR = False

def _hang(o): return K.xform(o, (-HINGE[0], HINGE[1], 0))        # from the car's frame into that of the door, whose origin is on the floor under its hinge

# ====================================================================================================================
# The props
# ====================================================================================================================
@prop('car_body', lod=1, ao=.60, lib='car')
def car_body():
    """The car without what moves: panels, bumpers, lamps, left door, and everything inside from the dashboard to the parcel shelf; in the frame of docs/CAR.md."""
    S, P, _ = _body(False); return K.join([S.mesh('body')]+P+cabin())
@prop('car_far', lod=1, ao=.60, lib='car')
def car_far():
    """The same car for the far side of the hall, the floor mirror and the contact shadow: both doors shut, seats as blocks."""
    S, _, _ = _body(True); P = [pad(.46, .14, .50, (x, .39, -.15), VINYL, 3, 0, 5) for x in (.34, -.34)]+[pad(.46, .60, .13, (x, .69, -.47), VINYL, 3, 0, 5, rx=-17) for x in (.34, -.34)]+[pad(.25, .15, .08, (x, 1.10, -.588), VINYL, 2) for x in (.34, -.34)]+[pad(1.1, .60, .12, (0, .64, -1.24), VINYL, 3, 0, 6, rx=-15), block(1.34, .03, 1.95, (0, .24, -.33), DARK, 0), block(1.34, .25, .30, (0, .77, .66), GRAIN, .03), block(1.3, .02, .32, (0, .90, -1.43), CARPET, 0)]
    for s in (1, -1): P += [block(.085, .09, .07, (s*.835, .972, .575), BLACK, .012), block(.005, .15, .15, (s*.655, .185, AXLE-.352), SEAL, 0, ry=90)]+lamp(s*.53)
    under = Skin(); sheet(under, lambda x, z: np.stack([x, .198+.074*soft((np.abs(z)-.80)/.3), z], -1), [-.70, -.42, .42, .70], [-1.58, -1.1, -.80, .80, 1.1, 1.64], DARK, out=lambda P: -UP(P)); P.append(under.mesh()); z = float(back(0, .652)[2]); P += [face(.49, .0955, (0, .652, z-.006), 'rear'), xf(face(.49, .0955, (0, 0, 0), 'front'), (0, .438, float(skirt(0, .44)[2])+.058), ry=180)]
    return K.join([S.mesh('far')]+P)
@prop('car_glass', lod=1, ao=.3, ground=False, lib='car')
def car_glass():
    """Panes of the car without the driver's. UVs tell them apart: windscreen around 0 (x and y in the car's frame), side windows from 10, rear window from 20."""
    return _body(False)[2].mesh('glass')
@prop('car_door', lod=1, ao=.45, ground=False, lib='car')
def car_door():
    """Driver's door, on the right; hangs from its hinge: origin on the floor under it."""
    S, P, _ = door_parts(); return _hang(other_side(K.join([S.mesh('door')]+P)))
@prop('car_door_glass', lod=1, ao=.3, ground=False, lib='car')
def car_door_glass():
    """Pane of the driver's door, in the same frame as the door."""
    return _hang(door_skin()[1].mirrored().mesh('glass'))
def _driver_door(): S, P, _ = door_parts(); return other_side(K.join([S.mesh('door')]+P))
car_body.shade = _driver_door; car_door.shade = lambda: _hang(car_body())          # export_props: what else keeps the light away

@prop('car_wheel', lod=.35, ao=.10, ground=False, lib='car')
def car_wheel():
    """Steel wheel with a small cap and a tyre that has hardly been used; its axle is x, the side one sees is +x."""
    t = [(.166, -.060), (.180, -.069), (.216, -.0775), (.246, -.073), (.262, -.060), (.2695, -.046)]; g = []
    for z in (-.022, .022): g += [(.270, z-.006), (.263, z-.004), (.263, z+.004), (.270, z+.006)]
    P = [K.lathe(t+g+[(r, -z) for r, z in t[::-1]], 'rubber_black', 32, sharp=30)]; P += [K.lathe([(.1665, .058), (.1740, .0665), (.1725, .0705), (.1680, .0700), (.1600, .0610), (.1520, .0560), (.1480, .030), (.1410, .0265), (.1230, .0330), (.0900, .0440), (.0740, .0440), (.0600, .0370), (.0500, .0365), (.0470, .0480), (.0420, .0530), (.0220, .0580), (0, .0590)], STEELY, 32, sharp=50), K.lathe([(0, -.03), (.150, -.03), (.166, -.060)], DARK, 20)]
    for i in range(10): a = math.radians(36*i); c, s = math.cos(a), math.sin(a); o = K.join([K.lathe([(.0128, .0006), (0, .0006)], DARK, 12), K.lathe([(.0165, .0000), (.0142, .0018), (.0125, .0007)], STEELY, 12)]); P.append(K.xform(K.xform(K.xform(o, scale=(1, 1.25, 1)), (.1230*1, 0, .0334), (0, 18.5, 0)), rot=(0, 0, 36*i)))
    P += [K.lathe([(.0095, 0), (.0090, .009), (.0060, .012), (0, .012)], 'steel', 6, (.0665*math.cos(math.radians(90*i+45)), .0665*math.sin(math.radians(90*i+45)), .0395)) for i in range(4)]
    o = K.join(P); return K.xform(o, rot=(0, 90, 0))
@prop('car_steer', lod=1, ao=.06, ground=False, lib='car')
def car_steer():
    """Steering wheel, .37 across, two spokes; turns around its own z axis, and the driver is on its -z side."""
    r = .1715; P = [K.tube([T((r*math.cos(math.pi*2*i/40), r*math.sin(math.pi*2*i/40), 0)) for i in range(40)], .0135, GRAIN, 9, closed=True)]
    for s in (1, -1): R = [[T((s*x, y0+h*a, z+d*b)) for a, b in ((-.5, -.3), (-.42, -.5), (.42, -.5), (.5, -.3), (.5, .5), (-.5, .5))] for x, y0, h, z, d in ((.030, -.006, .062, .006, .016), (.090, -.010, .044, .004, .012), (.140, -.014, .034, .001, .010), (.168, -.017, .032, .0, .012))]; o = loft(R, GRAIN, 50, cap0=False, cap1=False); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); P.append(o)
    P += [pad(.128, .092, .040, (0, -.006, -.004), GRAIN, 5, 0, 6), turned([(.0165, 0), (.0162, .0012), (.0150, .0016)], (0, -.004, -.0236), 'steel_dark', 20), face(.030, .030, (0, -.004, -.0250), 'boss'), turned([(.030, 0), (.030, .05)], (0, 0, .05), BLACK, 16)]; return K.join(P)
@prop('car_needle', lod=1, ao=.02, ground=False, lib='car')
def car_needle():
    """Needle for a dial of 47 mm, pointing up; turns around z, the driver is on its -z side."""
    o = K.from_data([T(p) for p in ((-.0012, -.011, -.0030), (.0012, -.011, -.0030), (.0004, .0390, -.0030), (-.0004, .0390, -.0030))], [[0, 3, 2, 1]], 'em_yellow', smooth=False); return K.join([o, turned([(.0075, 0), (.0073, .0042), (.0060, .0052), (0, .0052)], (0, 0, 0), BLACK, 16)])

@prop('raffle_stand', lod=.5, ao=.5, lib='car')
def raffle_stand():
    """Round platform for the car, 4.6 m across and 7 cm high, with a steel edge one can drive over; posts with a rope, behind the car only."""
    V = lambda o: K.uv_box(o); n = 72; P = [V(K.lathe([(2.135, .0695), (1.5, .0695), (.8, .0695), (0, .0695)], 'fabric_black', n)), K.lathe([(2.300, .0), (2.298, .006), (2.160, .0700), (2.134, .0715), (2.131, .0690)], 'steel', n, sharp=40)]; post = [(1.36, -1.52), (0, -2.04), (-1.36, -1.52)]
    for x, z in post: P += [xf(K.lathe([(0, 0), (.150, 0), (.152, .006), (.140, .014), (.060, .026), (.022, .040), (.0185, .052), (.0185, .870), (.0240, .876), (.0240, .930), (.030, .940), (.030, .950), (.018, .968), (0, .972)], 'steel', 20, sharp=45), (x, .070, z))]
    for (x0, z0), (x1, z1) in zip(post, post[1:]): P += [K.catenary(T((x0, .970, z0)), T((x1, .970, z1)), .15, .0175, 'velvet_red', 14, 8)]
    return K.join(P)
@prop('raffle_board', lod=1, ao=.5, lib='car')
def raffle_board():
    """Free-standing board, 1 m wide and 2.1 m high, lit by nothing but the hall: WIN THIS CAR. Its print comes from src/game/car_view.js."""
    P = [block(.030, 2.06, .040, (s*.485, 1.045, 0), 'alu', .004) for s in (-1, 1)]+[block(1.0, .034, .040, (0, y, 0), 'alu', .004) for y in (2.083, .500)]+[block(.940, 1.56, .012, (0, 1.290, 0), 'paint_grey', .001)]+[block(.030, 1.50, .022, (0, 1.29, -.015), 'alu_dark', .003)]+[block(.060, .016, .560, (s*.485, .012, 0), 'steel_dark', .005, 2) for s in (-1, 1)]+[block(.94, .020, .020, (0, .16, 0), 'alu', .003)]
    P += [xf(face(.930, 1.545, (0, 0, 0), 'board', True), (0, 1.290, .0072), ry=180)]+[block(.34, .030, .09, (.0, .535, .060), 'alu', .004)]+[block(.110, .006, .070, (.05*s-.03, .553+.006*i, .062), 'paper', 0, ry=7*s) for i, s in enumerate((1, -1, 1))]
    return K.join(P)
